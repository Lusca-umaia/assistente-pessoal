"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setTreatmentAction } from "@/actions/day";
import { Choice, Field, Select, Toggle } from "@/components/form";
import { Section } from "@/components/section";
import { DIRECT_KEY } from "@/features/chat/use-commands";
import { GOOGLE_FIRST_KEY, LIVE_VOICE_KEY, LIVE_VOICES } from "@/features/live/use-live";
import { VOICE_FX } from "@/features/voice/audio";
import { HANDS_FREE_KEY, useListener } from "@/features/voice/use-listen";
import { useVoice, type VoiceEngine } from "@/features/voice/use-voice";
import { useStored } from "@/lib/hooks";
import type { Treatment } from "@/services/integrations/settings";
import { useConnection } from "./use-connection";
import { ListenerField } from "./listener-field";
import { VoiceList } from "./voice-list";

const COMMANDS: [string, string][] = [
  ["Tarefas", "cria uma tarefa revisar o relatório para sexta; conclui essa; adia para amanhã; troca de tarefa; desfaz"],
  ["Calendário", "organiza a semana; remarca as atrasadas; encaixa o artigo"],
  ["Telas", "mostra as notícias; abre as tarefas; abre os ajustes de voz; fecha"],
  ["Dia", "fecha o dia; sincroniza; repete a apresentação"],
  ["Conversa", "para; continua; pula; ajuda"],
];

function TreatmentField({ initial }: { initial: Treatment }) {
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();

  const choose = (next: Treatment) => {
    setValue(next);
    startTransition(async () => {
      try {
        await setTreatmentAction(next);
      } catch {
        setValue(value);
        toast.error("Não foi possível mudar o tratamento. Tente de novo.");
      }
    });
  };

  return (
    <Field label="Como ele chama você" className="max-w-xs">
      <Select value={value} disabled={pending} onChange={(e) => choose(e.target.value as Treatment)}>
        <option value="nome">Pelo nome</option>
        <option value="senhor">De senhor</option>
        <option value="senhora">De senhora</option>
        <option value="nome_e_senhor">Pelo nome e de senhor</option>
        <option value="nome_e_senhora">Pelo nome e de senhora</option>
      </Select>
    </Field>
  );
}

interface Props {
  /** A voz local está em uso no servidor. */
  enabled: boolean;
  /** Voz local escolhida, se há alguma instalada. */
  model: string | null;
  treatment: Treatment;
  /** O reconhecimento de fala deste computador está instalado. */
  listener: boolean;
  /** O Gemini está escolhido e com chave. */
  gemini: boolean;
}

export function VoiceSettings({ enabled, model, treatment, listener, gemini }: Props) {
  const voice = useVoice({ piperAvailable: enabled && model !== null, model });
  const connection = useConnection("voz", "Voz local");
  const listening = useListener(listener);
  const canListen = listening.supported;
  const [handsFree, setHandsFree] = useStored(HANDS_FREE_KEY, "0");
  const [direct, setDirect] = useStored(DIRECT_KEY, "0");
  const [liveVoice, setLiveVoice] = useStored(LIVE_VOICE_KEY, LIVE_VOICES[0].id);
  const [googleFirst, setGoogleFirst] = useStored(GOOGLE_FIRST_KEY, "1");
  const [wanted, setWanted] = useState<VoiceEngine | null>(null);
  const engine = wanted ?? voice.engine;

  const choose = (next: VoiceEngine) => {
    setWanted(next);
    voice.setEngine(next);
    if (next === "piper" && !enabled) connection.connect();
  };

  return (
    <div className="space-y-12">
      <Section title="Voz">
        <div className="space-y-6 pt-1">
          <Choice
            name="motor"
            legend="De onde vem"
            value={engine}
            onChange={choose}
            options={[
              { value: "piper", title: "Deste computador", text: "Sem internet." },
              {
                value: "browser",
                title: "Do navegador",
                text: voice.hasNaturalVoices ? "As marcadas como natural são as neurais do Edge." : "No Microsoft Edge aparecem vozes mais realistas.",
              },
            ]}
          />
          {engine === "piper" ? (
            <>
              <VoiceList gemini={gemini} />
              <div className="grid max-w-xl gap-6 sm:grid-cols-2">
                <Field label="Tratamento do som" hint="Estúdio deixa a voz menos abafada.">
                  <Select value={voice.fx} onChange={(e) => voice.setFx(e.target.value)}>
                    {Object.entries(VOICE_FX).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Ritmo" hint="Só nas vozes do Kokoro.">
                  <Select value={voice.speed} onChange={(e) => voice.setSpeed(e.target.value)}>
                    <option value="0.9">Bem calmo</option>
                    <option value="0.95">Calmo</option>
                    <option value="1">Normal</option>
                    <option value="1.05">Ágil</option>
                    <option value="1.1">Bem ágil</option>
                  </Select>
                </Field>
              </div>
            </>
          ) : (
            <Field label="Timbre" className="max-w-sm">
              <Select value={voice.voice?.voiceURI ?? ""} onChange={(e) => voice.setVoiceURI(e.target.value)}>
                {voice.voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name.replace(/^(Microsoft|Google)\s*/, "").replace(/ Online \(Natural\).*$/, " (natural)")}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Section>

      <Section title="Conversa">
        <div className="space-y-6 pt-1">
          <TreatmentField initial={treatment} />
          <ListenerField local={listening.local} onChoose={listening.choose} />
          <Toggle
            label="Voz do Google primeiro"
            hint="O Jarvis fala e ouve pela conversa ao vivo do Gemini 3.8 Live, que abre ao iniciar o dia, ao apertar o microfone ou quando ele vai falar, e para assim que você fala. Enquanto ela estiver aberta, o microfone vai para o Google. Sem a chave do Gemini, ou se a conversa cair, ele volta para a voz de cima."
            checked={googleFirst === "1"}
            onChange={(on) => setGoogleFirst(on ? "1" : "0")}
          />
          <Field
            label="Voz do Google"
            hint="Também no botão de ondas da barra do Jarvis, mesmo com a opção acima desligada."
            className="max-w-xl"
          >
            <Select value={liveVoice} onChange={(e) => setLiveVoice(e.target.value)} className="max-w-xs">
              {LIVE_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Field>
          <Toggle
            label="Responder quando eu disser “Jarvis”"
            hint={
              !canListen
                ? "Este navegador não reconhece fala. Use o Chrome ou o Edge."
                : listening.local
                  ? "O microfone fica aberto, e o áudio não sai deste computador."
                  : "O microfone fica aberto. No Chrome e no Edge, o áudio é processado na nuvem deles."
            }
            checked={canListen && handsFree === "1"}
            disabled={!canListen}
            onChange={(on) => setHandsFree(on ? "1" : "0")}
          />
          <Toggle
            label="Criar tarefa sem perguntar"
            hint="Só quando o comando diz tudo o que a base pede. Dá para desfazer."
            checked={direct === "1"}
            onChange={(on) => setDirect(on ? "1" : "0")}
          />
        </div>
      </Section>

      <Section title="O que dá para pedir">
        <dl className="divide-y">
          {COMMANDS.map(([title, examples]) => (
            <div key={title} className="grid gap-x-6 py-3 text-[15px] sm:grid-cols-[8rem_minmax(0,1fr)]">
              <dt className="text-ink-3">{title}</dt>
              <dd className="text-ink-2">{examples}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-ink-3">Qualquer outra frase ele responde como pergunta.</p>
      </Section>
    </div>
  );
}
