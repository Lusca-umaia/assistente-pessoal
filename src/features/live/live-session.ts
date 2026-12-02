/**
 * Conversa ao vivo com o Gemini 3.8 Live, direto do navegador: o microfone fica aberto,
 * o Jarvis lê a apresentação com a voz do Gemini e para assim que a pessoa fala.
 * O servidor só cria o token de uso único (/api/live); a chave fica lá.
 */

import { openMicrophone } from "@/features/voice/microphone";
import { READ_PREFIX } from "@/services/jarvis/live-protocol";

const URL_BASE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const INPUT_RATE = 16_000;
const OUTPUT_RATE = 24_000;
/** Áudio do microfone enviado por vez. */
const SEND_MS = 100;
/** Espera pelo texto do que a pessoa disse antes de tocar a resposta: pode ser um comando. */
const HEARD_WAIT_MS = 350;
/** A pessoa falou e o Jarvis não respondeu (ruído, outra pessoa): a apresentação segue. */
const NO_ANSWER_MS = 2500;

/** Comandos reconhecidos por regra; a função só repassa a frase. */
const COMMAND_TOOL = {
  name: "executar_comando",
  description:
    "Executa um comando na central do Jarvis e devolve o resultado. Use para: pular, continuar ou parar a apresentação; repetir a apresentação; concluir, adiar ou trocar tarefa; desfazer; mostrar ou fechar notícias, clima, mercado ou e-mails; abrir uma página; criar uma tarefa; organizar a semana; fechar o dia; sincronizar.",
  parameters: {
    type: "OBJECT",
    properties: {
      frase: {
        type: "STRING",
        description:
          "O pedido como uma ordem curta em português, no formato: pula; continua; para; repete a apresentação; conclui <tarefa>; adia <tarefa> para sexta; troca de tarefa; desfaz; mostra as notícias; fecha; cria uma tarefa <descrição>; organiza a semana; fecha o dia.",
      },
    },
    required: ["frase"],
  },
};

/** Perguntas que precisam de busca: a central do Jarvis responde, e o Gemini fala. */
const CONSULT_TOOL = {
  name: "consultar_central",
  description:
    "Pergunta à central do Jarvis quando a resposta precisa de algo que não está em <dia> nem em <noticias>: procurar ou ler e-mails, buscar notícias sobre um assunto, fatos de enciclopédia, ou planejar e reorganizar tarefas. Devolve a resposta pronta.",
  parameters: {
    type: "OBJECT",
    properties: {
      pergunta: {
        type: "STRING",
        description: "A pergunta da pessoa, completa e compreensível sozinha: troque \"isso\" ou \"esse\" pelo assunto.",
      },
    },
    required: ["pergunta"],
  },
};

export type LiveStatus = "connecting" | "open" | "closed";

export interface LiveEvents {
  onStatus: (status: LiveStatus, error?: string) => void;
  onSpeaking: (speaking: boolean) => void;
  /** A pessoa começou a falar. */
  onUserSpeech: () => void;
  /** O que a pessoa disse. True: era um comando e já foi tratado (a resposta do Gemini é descartada). */
  onHeard: (text: string) => boolean;
  /** Terminou de responder (ou ninguém respondeu): a apresentação pode continuar. */
  onAnswerEnd: () => void;
  /** Legenda do que o Jarvis responde. */
  onCaption: (text: string | null) => void;
  /** Função chamada pelo Gemini; devolve o resultado em texto. */
  onTool: (name: string, args: Record<string, unknown>) => Promise<string>;
}

interface Output {
  ctx: AudioContext;
  node: AudioNode;
}

interface Read {
  lines: string[];
  onLine?: (text: string, index: number) => void;
  resolve: (completed: boolean) => void;
}

interface Turn {
  kind: "read" | "answer";
  muted: boolean;
  /** Áudio esperando saber se a pessoa deu um comando. */
  held: Int16Array[] | null;
  read: Read | null;
  /** Letras já transcritas e onde cada linha começa. */
  letters: number;
  line: number;
  done: boolean;
  caption: string;
}

interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] };
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  voiceActivity?: { type?: string };
  goAway?: object;
}

/** O motivo do Google, em português quando é um dos conhecidos. */
function closeReason(reason: string) {
  if (/quota/i.test(reason)) return "A cota do Gemini Live acabou por agora. Tente de novo daqui a pouco.";
  if (/api key|permission|unauthori/i.test(reason)) return "A chave do Gemini não abre a conversa ao vivo.";
  return reason ? `A conversa ao vivo caiu: ${reason}` : "A conversa ao vivo caiu.";
}

const letterCount = (text: string) => text.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").length;

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(data: string) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
}

export class LiveSession {
  /** O que é particular pode ir para o Google (Ajustes, Inteligência). */
  seesPrivate = false;
  private ws: WebSocket | null = null;
  private readonly closing = new AbortController();
  private ready: Promise<boolean>;
  private setReady!: (ok: boolean) => void;
  private turn: Turn | null = null;
  private pendingRead: Read | null = null;
  /** O próximo turno do Gemini já nasce calado (pararam a leitura antes de ela começar). */
  private muteNext = false;
  /** O próximo turno veio de algo escrito, não falado: não espera o texto do que foi ouvido. */
  private typed = false;
  private heard = "";
  /** O que a pessoa disse por último já foi conferido (comando ou pergunta). */
  private heardDone = true;
  /** A pessoa está falando agora. */
  private talking = false;
  /** O último pedido era comando, já executado pelo app: a resposta do Gemini a ele não toca
   * e o executar_comando que ele chamar não roda de novo. Vale até a pessoa falar ou escrever. */
  private muteAnswer = false;
  private sources = new Set<AudioBufferSourceNode>();
  private playhead = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private noAnswer: ReturnType<typeof setTimeout> | undefined;
  private speaking = false;

  constructor(
    private readonly output: Output,
    private readonly events: LiveEvents,
  ) {
    this.ready = new Promise((resolve) => (this.setReady = resolve));
  }

  /** Abre a conversa: token, conexão, instruções e microfone. */
  async connect(voiceName: string) {
    const { signal } = this.closing;
    this.events.onStatus("connecting");
    try {
      const response = await fetch("/api/live", { method: "POST", signal });
      if (!response.ok) throw new Error(await response.text());
      const { token, model, instructions, seesPrivate } = (await response.json()) as { token: string; model: string; instructions: string; seesPrivate: boolean };
      if (signal.aborted) return;
      this.seesPrivate = seesPrivate;

      const ws = new WebSocket(`${URL_BASE}?access_token=${encodeURIComponent(token)}`);
      this.ws = ws;
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${model}`,
              generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
              systemInstruction: { parts: [{ text: instructions }] },
              // A busca do Google não entra: no plano grátis, ela derruba a conversa por cota.
              tools: [{ functionDeclarations: [COMMAND_TOOL, CONSULT_TOOL] }],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              contextWindowCompression: { slidingWindow: {} },
            },
          }),
        );
      ws.onmessage = (event) => void this.receive(event.data);
      ws.onclose = (event) => this.end(event.code === 1000 ? undefined : closeReason(event.reason));
      ws.onerror = () => this.end("Não foi possível falar com o Gemini.");

      if (!(await this.ready)) return;
      let frames: Float32Array[] = [];
      let length = 0;
      let rate = INPUT_RATE;
      rate = await openMicrophone({
        rate: INPUT_RATE,
        frameMs: 20,
        signal,
        onFrame: (frame) => {
          frames.push(frame);
          length += frame.length;
          if (length < (rate * SEND_MS) / 1000) return;
          this.sendAudio(frames, rate);
          frames = [];
          length = 0;
        },
        onEnded: () => this.end("O microfone foi desconectado."),
      });
      this.events.onStatus("open");
    } catch (error) {
      const name = (error as Error).name;
      if (signal.aborted) return;
      this.end(name === "NotAllowedError" ? "O navegador não deu acesso ao microfone." : (error as Error).message || "Não foi possível abrir a conversa ao vivo.");
    }
  }

  /** Lê o texto com a voz do Gemini. True se leu até o fim; false se parou no meio. */
  async read(lines: string[], onLine?: Read["onLine"]): Promise<boolean> {
    if (!(await this.ready) || this.closing.signal.aborted) return false;
    this.silence();
    this.muteNext = false;
    return new Promise<boolean>((resolve) => {
      this.pendingRead = { lines, onLine, resolve };
      this.send({ clientContent: { turns: [{ role: "user", parts: [{ text: `${READ_PREFIX} ${lines.join(" ")}` }] }], turnComplete: true } });
    });
  }

  /** Pergunta escrita: o Gemini responde com a própria voz. */
  async ask(text: string) {
    if (!(await this.ready) || this.closing.signal.aborted) return false;
    this.silence();
    this.muteNext = false;
    this.muteAnswer = false;
    this.typed = true;
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
    return true;
  }

  /** Para de falar já; o que ainda vier deste turno é descartado. */
  silence() {
    this.stopAudio();
    if (this.turn?.done) this.turn = null; // só faltava tocar
    if (this.turn) this.turn.muted = true;
    else if (this.pendingRead) this.muteNext = true;
    this.turn?.read?.resolve(false);
    if (this.turn) this.turn.read = null;
    this.pendingRead?.resolve(false);
    this.pendingRead = null;
    this.events.onCaption(null);
  }

  close() {
    this.silence();
    this.closing.abort();
    this.ws?.close(1000);
    this.ws = null;
    this.setReady(false);
  }

  private end(error?: string) {
    if (this.closing.signal.aborted) return;
    this.close();
    this.events.onStatus("closed", error);
  }

  private send(message: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private sendAudio(frames: Float32Array[], rate: number) {
    const pcm = new Int16Array(frames.reduce((sum, f) => sum + f.length, 0));
    let at = 0;
    for (const frame of frames) for (const s of frame) pcm[at++] = Math.max(-1, Math.min(1, s)) * 32767;
    this.send({ realtimeInput: { audio: { data: toBase64(new Uint8Array(pcm.buffer)), mimeType: `audio/pcm;rate=${rate}` } } });
  }

  private async receive(data: unknown) {
    const text = typeof data === "string" ? data : await (data as Blob).text();
    const message = JSON.parse(text) as ServerMessage;

    if (message.setupComplete) return this.setReady(true);
    if (message.goAway) return this.end("A conversa ao vivo chegou ao limite de tempo.");
    if (message.toolCall) {
      // O que a pessoa disse pode ser um comando que o app já executa: não executa duas vezes.
      const handled = this.settleHeard();
      return void this.answerTools(message.toolCall.functionCalls ?? [], handled);
    }
    if (message.voiceActivity?.type === "ACTIVITY_START") return this.userStarted();
    if (message.voiceActivity?.type === "ACTIVITY_END") return this.userStopped();

    const content = message.serverContent;
    if (!content) return;
    if (content.interrupted) return this.interrupted();
    if (content.inputTranscription?.text) {
      this.heard += content.inputTranscription.text;
      // O texto chegou depois de ela parar de falar: confere já.
      if (!this.talking) this.settleHeard();
    }

    const chunks = (content.modelTurn?.parts ?? []).flatMap((p) => (p.inlineData?.data ? [fromBase64(p.inlineData.data)] : []));
    if (chunks.length || content.outputTranscription?.text) {
      const turn = this.turn ?? this.begin();
      if (content.outputTranscription?.text) this.transcribed(turn, content.outputTranscription.text);
      for (const pcm of chunks) this.audio(turn, pcm);
    }
    if (this.turn && !this.heardDone && this.heard && this.turn.held) this.decide(this.turn);
    if (content.turnComplete && this.turn) {
      this.turn.done = true;
      this.finishWhenPlayed(this.turn);
    }
  }

  /** O Gemini começou a falar: lendo a apresentação ou respondendo. */
  private begin(): Turn {
    clearTimeout(this.noAnswer);
    const read = this.pendingRead;
    this.pendingRead = null;
    const answer = !read;
    const turn: Turn = {
      kind: read ? "read" : "answer",
      muted: this.muteNext || (answer && this.muteAnswer),
      // Resposta a algo falado e ainda não conferido: espera o texto, que pode ser um comando.
      held: answer && !this.typed && !this.heardDone ? [] : null,
      read,
      letters: 0,
      line: -1,
      done: false,
      caption: "",
    };
    this.muteNext = false;
    this.typed = false;
    this.turn = turn;
    if (turn.held) this.later(() => this.turn === turn && turn.held && this.decide(turn), HEARD_WAIT_MS);
    if (read) this.lineAt(turn, 0);
    return turn;
  }

  /** Confere uma vez o que a pessoa disse. True: era comando, e o app já executou. */
  /** Confere o que a pessoa disse uma vez só; depois, diz se era comando. */
  private settleHeard() {
    if (this.heardDone) return this.muteAnswer;
    this.heardDone = true;
    const said = this.heard.trim();
    this.muteAnswer = said !== "" && this.events.onHeard(said);
    return this.muteAnswer;
  }

  /** Comando: o app executa e o Gemini se cala. Pergunta: toca a resposta guardada. */
  private decide(turn: Turn) {
    const held = turn.held ?? [];
    turn.held = null;
    if (this.settleHeard()) {
      turn.muted = true;
      return;
    }
    for (const pcm of held) this.audio(turn, pcm);
  }

  private transcribed(turn: Turn, text: string) {
    if (turn.kind === "answer") {
      turn.caption += text;
      if (!turn.muted) this.events.onCaption(turn.caption.trim());
      return;
    }
    // Na leitura, acompanha em que linha está, para retomar dela se parar.
    const read = turn.read;
    if (!read) return;
    turn.letters += letterCount(text);
    let total = 0;
    for (let i = 0; i < read.lines.length; i++) {
      if (turn.letters <= total) break;
      if (i > turn.line) this.lineAt(turn, i);
      total += letterCount(read.lines[i]);
    }
  }

  /** Avisa a linha quando o áudio chegar nela. */
  private lineAt(turn: Turn, index: number) {
    turn.line = index;
    const read = turn.read;
    if (!read) return;
    const delay = Math.max(0, (this.playhead - this.output.ctx.currentTime) * 1000);
    this.later(() => turn.read === read && !turn.muted && read.onLine?.(read.lines[index], index), delay);
  }

  private audio(turn: Turn, pcm: Int16Array) {
    if (turn.muted) return;
    if (turn.held) {
      turn.held.push(pcm);
      return;
    }
    const { ctx, node } = this.output;
    const buffer = ctx.createBuffer(1, pcm.length, OUTPUT_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
    const source = new AudioBufferSourceNode(ctx, { buffer });
    source.connect(node);
    const at = Math.max(ctx.currentTime + 0.04, this.playhead);
    source.start(at);
    this.playhead = at + buffer.duration;
    this.sources.add(source);
    this.setSpeaking(true);
    source.onended = () => {
      this.sources.delete(source);
      if (this.sources.size === 0) this.setSpeaking(false);
    };
  }

  /** Termina o turno quando o último pedaço de áudio acabar de tocar. */
  private finishWhenPlayed(turn: Turn) {
    const left = Math.max(0, (this.playhead - this.output.ctx.currentTime) * 1000);
    this.later(() => {
      if (this.turn !== turn) return;
      this.turn = null;
      if (turn.kind === "read") {
        turn.read?.resolve(!turn.muted);
        return;
      }
      this.events.onCaption(null);
      // Comando tratado pelo app: quem segue a apresentação é ele.
      if (!turn.muted) this.events.onAnswerEnd();
    }, left + 120);
  }

  private userStarted() {
    clearTimeout(this.noAnswer);
    this.talking = true;
    this.muteAnswer = false;
    this.heard = "";
    this.heardDone = false;
    this.events.onUserSpeech();
  }

  /** Depois de uma função, o Gemini deveria falar; se não falar, a apresentação segue. */
  private waitAnswer() {
    clearTimeout(this.noAnswer);
    this.noAnswer = setTimeout(() => {
      if (!this.turn && !this.pendingRead) this.events.onAnswerEnd();
    }, NO_ANSWER_MS);
  }

  private userStopped() {
    clearTimeout(this.noAnswer);
    this.talking = false;
    // Comando dito: o app executa sem esperar o Gemini, que pode nem responder.
    if (this.heard.trim() && this.settleHeard()) return;
    this.noAnswer = setTimeout(() => {
      if ((this.turn && !this.turn.muted) || this.pendingRead) return;
      // Ninguém respondeu: talvez seja um comando, senão foi ruído.
      if (this.settleHeard()) return;
      this.events.onAnswerEnd();
    }, NO_ANSWER_MS);
  }

  /** A pessoa falou por cima: o Gemini parou e vai responder. */
  private interrupted() {
    this.stopAudio();
    const turn = this.turn;
    this.turn = null;
    turn?.read?.resolve(false);
    this.events.onCaption(null);
  }

  private async answerTools(calls: { id: string; name: string; args?: Record<string, unknown> }[], handled: boolean) {
    const run = (name: string, args: Record<string, unknown>) =>
      handled && name === COMMAND_TOOL.name ? Promise.resolve("Já foi feito pela central. Não diga nada.") : this.events.onTool(name, args).catch(() => "Não foi possível executar.");
    const functionResponses = await Promise.all(calls.map(async ({ id, name, args }) => ({ id, name, response: { resultado: await run(name, args ?? {}) } })));
    if (this.closing.signal.aborted) return;
    this.send({ toolResponse: { functionResponses } });
    this.waitAnswer();
  }

  private stopAudio() {
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {}
    }
    this.sources.clear();
    this.playhead = 0;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.setSpeaking(false);
  }

  private later(run: () => void, ms: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private setSpeaking(speaking: boolean) {
    if (speaking === this.speaking) return;
    this.speaking = speaking;
    this.events.onSpeaking(speaking);
  }
}
