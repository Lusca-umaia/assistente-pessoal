# Jarvis

Assistente pessoal que fala o seu dia em voz alta. Junta as suas tarefas (guardadas aqui, com cópia
opcional no Notion), a Google Agenda, o Gmail, as reuniões do Meet, o clima, as cotações e as notícias, diz o que fazer primeiro e atende por
voz ou por escrito. Roda no seu computador, com modelo local (Ollama) ou Gemini.

## As telas

- **Hoje:** ao abrir, o Jarvis apresenta o dia, uma seção por vez. Depois ficam o que fazer agora, as
  outras tarefas de hoje, a anotação do dia e o resto do dia numa linha só. Clima, dólar, e-mails e
  notícias abrem pelas palavras do topo. A lua fecha o dia.
- **Tarefas:** a semana, as tarefas por área, as sem data e as recorrentes, com *Nova tarefa* e
  *Organizar a semana*.
- **Reuniões:** as que já terminaram, com resumo, decisões, pendências, as suas tarefas e a transcrição.
- **Ajustes:** conexões, inteligência, voz e conversa, perfil.

## Como rodar

1. Node 20.9 ou mais novo. `npm install` (já gera o client do Prisma).
2. Copie `.env.example` para `.env.local` e preencha. É o único arquivo de configuração lido.
3. `npm run db:deploy` cria o banco em `.data/assistente.db`. Rode de novo depois de cada atualização
   do código que trouxer migrações novas.
4. Instale o Ollama com o modelo de `AI_MODEL` (`npm run models` ajuda). Se estiver desligado, o app o
   liga sozinho; `OLLAMA_AUTOSTART=0` desativa.
5. `npm run dev` e abra http://localhost:3000.

No Google Cloud, crie uma credencial **Aplicativo da Web** com o redirecionamento
`http://localhost:3000/api/auth/google/callback` e ative as APIs Calendar e Drive (e Gmail, se for
usar). Com a tela de consentimento em modo de teste, o seu e-mail precisa estar em *Usuários de teste*.

O Notion é opcional: as tarefas e as áreas moram no banco daqui. Para ter uma cópia numa base de lá,
crie uma integração interna em https://www.notion.so/profile/integrations, adicione-a à sua base de
tarefas (menu •••, Conexões) e cole o token em *Ajustes*. Sem conexão salva pela tela, valem
`NOTION_TOKEN` e `NOTION_DATABASE_ID`. As propriedades são reconhecidas pelo tipo e pelo nome; se a sua
base usa outros, defina `NOTION_PROP_*`.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run db:deploy` | aplica as migrações que faltam no banco |
| `npm run db:migrate` | cria uma migração depois de mudar o `schema.prisma` (desenvolvimento) |
| `npm run db:studio` | abre o banco no Prisma Studio |
| `npm run sync` | atualização sem navegador, para o Agendador de Tarefas |
| `npm run models` | gerencia os modelos do Ollama |
| `npm run voice:install` | instala uma voz (`-- kokoro`, 500 MB; `-- chatterbox`, 1,6 GB) ou a escuta (`-- parakeet`, 700 MB) |

## Como funciona

**Apresentação.** Uma fala só, em que cada parte entrega a próxima: o seu dia, a caixa de entrada, o
mundo, e de volta ao que define o dia. Um modelo grande escreve dois blocos a partir dos destaques de
`lib/jarvis/story.ts`. Um pequeno só resume as notícias, e a costura é por regra (`weave.ts`).
Fala com número que não está nos dados é trocada pela versão por regra. Seta para a direita pula, Esc
encerra.

- **Ordem:** decidida pelo dia (`lib/jarvis/order.ts`). Uma reunião daqui a pouco abre o dia, chuva
  forte ou calor puxam o clima para a frente, um dia apertado começa pelas tarefas. O mercado abre o
  mundo quando alguma cotação se mexeu 1% ou mais; parado, fica para depois das notícias.
- **Destaque:** enquanto fala de uma parte, o Jarvis projeta em letras grandes o que importa nela
  ("Chuva amanhã 78%", "1 não cabe hoje"). O modelo grande escolhe; sem número fora dos dados, vale o
  dele, senão o por regra (`highlightFor` em `story.ts`).
- **Itens citados:** nas tarefas e na agenda, cada linha aparece quando a fala a cita e fica em
  evidência enquanto é o assunto (`lib/jarvis/mention.ts`). Na última fala da parte, entra o que faltou.
- **Agenda:** quando um compromisso de hoje tem uma reunião anterior com o mesmo nome e com resumo, o
  Jarvis lembra o que ficou pendente ou decidido. Com o Gemini, só se ele puder ler reuniões.
- **Tarefas:** aparecem como linha do tempo, com horário sugerido, duração e "Comece por aqui". A fala
  diz quanto as tarefas somam e o que não cabe no dia.
- **Notícias:** uma por tema, a mais relevante (a que as duas fontes deram, ou a do alto do feed), uma
  depois da outra, sem anunciar o tema.
- **Conectivos:** em cerca de metade das passagens, a parte começa ligando à anterior ("Enquanto isso,",
  "Mais para frente,"). A escolha muda de um dia para o outro.
- **Encerramento:** termina com uma frase de um estoico, da [stoic-quotes.com](https://www.stoic-quotes.com),
  traduzida pela IA (`lib/jarvis/stoic.ts`). Sem IA ou sem resposta, vale uma frase de uma lista própria.

**O que fazer agora.** Por regra (`lib/focus/plan.ts`): prazo, atraso, prioridade, andamento,
esforço, o tamanho da janela livre, o melhor horário da pessoa e, para desempatar, a ordem das áreas.
*Trocar* mostra outra tarefa; *Adiar* passa para amanhã.

**Quanto tempo leva.** O "Resto do dia" e o "cerca de" da tarefa usam, nesta ordem: a Duração que a
pessoa deu (em minutos, na ficha, na proposta ou dita: "leva 40 minutos", "uma hora e meia"); o
Esforço (raso 20, médio 45, profundo a sessão de foco); o tipo pelo nome (`minutesByTitle` em
`lib/tasks/infer.ts`: pagar, ligar ou mandar mensagem 15; correção ou leitura 45; lista de exercícios 60;
estudar ou escrever a sessão; prova, TCC ou apresentação pelo menos 90); e, sem nada disso, 30. Pela
conversa a IA também sugere a duração, marcada como deduzida. A Duração fica só no SQLite: o Notion
não tem esse campo.

**Tarefas** (`lib/tasks/store.ts`). Ficam no SQLite, com os campos da Central de Tarefas do
Notion: Tarefa, Status, Área, Quando, Prazo, Prioridade, Esforço e Recorrência, mais a Duração, que é só
daqui. "Hoje" vale pelo Quando
ou pelo Prazo. Dá para criar à mão (*Nova tarefa*, em Tarefas e no alto de Hoje), por comando ou pela
conversa. Pela conversa também dá para mudar uma tarefa ("muda a prioridade do relatório para alta",
"o prazo do artigo é dia 10") e apagar ("apaga a tarefa do café"). Criar, remarcar, mudar e apagar passam
por uma proposta, que mostra o antes e o depois, e dá para desfazer: a tarefa mudada volta como estava, e a
apagada volta a existir. Comandos e dias são resolvidos por regra (`lib/tasks/parse.ts` e `arrange.ts`).

**Reuniões anteriores** (`lib/jarvis/meetings.ts`). Perguntas como "o que ficou decidido na reunião com o
cliente?" procuram nos resumos das reuniões que já aconteceram (resumo, decisões e pendências) e respondem
com elas, com o link de cada reunião. O resumo existe quando a transcrição chega ao Drive. Como e-mails,
são particulares: só vão para o Gemini se *Ajustes, Inteligência* permitir.

**Cópia no Notion** (`lib/notion/sync.ts`), se conectado. Cada mudança daqui vai para a página de
lá logo depois de gravada, sem a tela esperar; a sincronização (ao abrir o dia, em *Atualizar* e a cada
poucos minutos) manda o que ficou pendente e traz o que mudou lá. Na mesma tarefa, vale a mudança daqui
que ainda não foi enviada. Prioridade e esforço viram a opção do mesmo nível (Alta e High), e a área
criada aqui é criada lá. Página arquivada no Notion apaga a tarefa daqui; página que sumiu sem rastro
ganha uma nova. Com o Notion fora do ar, tudo continua funcionando, e o aviso aparece em Hoje.
Desconectar não apaga nada. Notas, relações e as diárias criadas por modelo do Notion não são tocadas.

**Tarefa nova pela conversa.** Basta falar da tarefa ("tenho que entregar o trabalho de Script na
sexta"): a IA tira o título (no padrão "Disciplina - Entrega" da base), a área, o Quando e o Prazo, e
deduz prioridade e esforço pelo tipo (`lib/tasks/infer.ts`): entrega, prova e conta são prioridade
alta; estudar, escrever e programar são esforço profundo; ligar, pagar e marcar são rasos. A proposta
aparece como uma ficha, "Entendi assim", com o que foi deduzido marcado e o motivo; mudar um campo tira
a marca. Com "cria uma tarefa…" a ficha abre na hora com o que a regra entendeu e a IA completa em
seguida, sem passar por cima do que a pessoa já tiver mudado. Sem IA, as mesmas deduções valem por
palavras-chave. O que a pessoa disse com todas as letras ("prioridade baixa") sempre vale.

**Áreas** (`actions/areas.ts`). Ficam no banco daqui; quem começa sem o Notion ganha Trabalho, Estudos,
Pessoal e Casa. Dá para criar e apagar na própria criação de tarefas e em *Por área*, e, com o Notion,
a mesma mudança é feita lá. Apagar pede para onde vão as tarefas, contando as concluídas, e não tem
volta. Só a pessoa faz isso, pela tela: a voz leva até lá e a IA não tem acesso. A ordem de importância,
por arraste ou pelas setas, fica só neste banco.

**Ritmo** (`lib/rhythm.ts`), em *Ajustes, Perfil*: melhor horário para foco, duração da sessão, limite de
horas por dia e dias de descanso. As tarefas profundas esperam pelo melhor horário quando há espaço nele;
organizar a semana e fechar o dia respeitam o limite e o descanso. Prazo de hoje passa na frente de tudo.

**Sobre você**, na mesma tela: objetivos, gostos, o que evitar e o tom do Jarvis. Entra na conversa e nas
falas escritas pelo Gemini. Os textos só vão para o Gemini se a pessoa liberar; o tom vai sempre. Uma
resposta do modelo local que possa citá-los também não volta para o Gemini no histórico.

**Limites da IA nas tarefas** (`lib/tasks/planner.ts`). Ela só propõe criar e mudar o Quando, entre
opções de uma lista fechada, e não calcula datas. O servidor confere de novo. Há um limite diário de
pedidos ao Gemini e de mudanças vindas da IA.

**Fechar o dia** (`lib/focus/closing.ts`). Mostra o que foi feito, sugere um dia para o que sobrou
(prazo, descanso e limite do dia) e prepara o próximo. Nada muda antes de confirmar.

**Conversa.** Microfone, barra de espaço, texto ou "Jarvis, ..." com o microfone aberto. Responde com os
dados do dia, a matéria da notícia, o Google Notícias, a Wikipédia e os e-mails, e mostra as fontes.
Perguntar no meio da apresentação a pausa. Enquanto você pergunta, o que roda ao fundo espera
(`lib/ai/priority.ts`).

**Escuta** (*Ajustes, Voz e conversa*). Neste computador, com o
[Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) (NVIDIA, CC BY 4.0) no
processador, ou pelo navegador, que no Chrome e no Edge processa o áudio na nuvem deles. No local, a página
percebe quando há fala (`browser/local-recognition.ts`) e manda só esses trechos a `/api/stt`; nada é
gravado. Ele adivinha o idioma, então um áudio curto é ouvido também depois de uma frase sintética em
português (`scripts/parakeet-context.wav`). Mesmo assim, uma palavra solta pode sair errada: frases inteiras
funcionam melhor. Só testado no Windows.

**Comandos** (`lib/jarvis/commands.ts`). "conclui essa", "adia para sexta", "cria uma tarefa...",
"organiza a semana", "remarca as atrasadas", "encaixa o artigo", "desfaz", "mostra as notícias", "abre
as tarefas", "fecha o dia", "sincroniza" e outros, listados em *Ajustes, Voz e conversa*. São
reconhecidos sem IA. Se o nome servir para mais de uma tarefa, o Jarvis pergunta antes.

**E-mails úteis** (`lib/jarvis/emails.ts`). Lê até 20 não lidos da caixa principal, separa até 5
que pedem atenção e resume só esses. Nada é alterado no Gmail, e os resumos ficam na memória.

**Modelo.** O Gemini ou o deste computador, em *Ajustes, Inteligência*. O local só entra onde a pessoa
escolher: como principal, como reserva ou para o que é particular (por padrão, e-mails e transcrições não
vão para o Gemini). O que muda entre os dois está em
`lib/ai/profile.ts` (contexto e estilo) e `tuning.ts` (temperatura e limites). O jeito de falar
está em `lib/jarvis/persona.ts`.

**Voz.** [Piper](https://github.com/rhasspy/piper), offline, com as vozes Faber, Cadu e Jeff
([NabuCasa/voice-datasets](https://github.com/NabuCasa/voice-datasets), CC0) e Edresson
([TTS-Portuguese-Corpus](https://github.com/Edresson/TTS-Portuguese-Corpus), CC BY 4.0). Se falhar,
entra a do navegador, que no Edge tem vozes neurais.

**Kokoro** (`lib/voice/kokoro.ts`, Windows). [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M)
(Apache 2.0) no processador, num processo próprio (`scripts/kokoro-worker.mjs`). O texto vira sons pelo
espeak-ng que vem com o Piper, na notação do treino ("tch", "dj" e ditongos são um símbolo só), e um
dicionário corrige nomes e estrangeirismos: palavra lida errado entra em `PRONUNCIATION`. As vozes são
misturas de estilos gravados (`catalog.ts`): a primeira metade de cada estilo é o timbre, e a segunda, o
ritmo. Se falhar, o Piper assume.

**Voz avançada** (`lib/voice/chatterbox.ts`, Windows com placa de vídeo). O
[Chatterbox Multilingual](https://huggingface.co/onnx-community/chatterbox-multilingual-ONNX) com o
decodificador do [Turbo](https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX), ambos MIT, num processo
próprio (`scripts/chatterbox-worker.mjs`). Mais natural, mas ocupa a placa: em uso, a IA deste computador
fica desligada e tudo depende do Gemini. Na bateria pode falar com pausas. A voz de referência
(`scripts/chatterbox-reference.wav`) é sintética, feita com o Kokoro (Apache 2.0). O áudio não leva a marca
d'água da Resemble. Se falhar, o Piper assume. O navegador só libera som depois de um clique.

**Conversa ao vivo** (`hooks/use-live.ts` e `browser/live-session.ts`, botão de ondas na barra do Jarvis). Com o
[Gemini 3.8 Live](https://aistudio.google.com/docs/models/gemini-3.8-live), o Jarvis lê a apresentação com
a voz do Gemini e ouve o tempo todo: quem fala por cima interrompe, pergunta e a apresentação continua de
onde parou. O servidor só cria um token de uso único (`/api/live`) com as instruções do dia; o áudio vai do
navegador direto ao Google. A voz do Google vem primeiro (*Ajustes, Voz e conversa*, ligado por padrão):
havendo chave do Gemini, a conversa abre ao iniciar o dia, ao apertar o microfone, ao escrever uma pergunta
ou quando o Jarvis vai falar. Se ela não abrir ou cair, ele volta para a voz deste computador e não tenta de
novo sozinho naquela página; encerrada pela pessoa, também só reabre quando ela pedir. Comandos ditos ("pula", "conclui essa") continuam
reconhecidos por regra, aqui; a resposta do Gemini a eles é descartada. Para tarefas, o Gemini chama funções
com campos tipados (`criar_tarefa`, `editar_tarefa`, `apagar_tarefa`, `concluir_tarefa`, `adiar_tarefa`), com
as áreas, prioridades e esforços da pessoa como lista fechada; o app confere e abre a proposta, que ela
confirma dizendo "confirma". As funções são montadas no servidor (`liveTools`, em `lib/jarvis/live.ts`). O
resto dos comandos vai por `executar_comando`, como frase. O que não está nos dados do dia (procurar
e-mails, reuniões anteriores, notícias sobre um assunto, a enciclopédia, planejar várias tarefas) o Gemini
pede à central pela função `consultar_central`, que roda a mesma conversa do chat, e fala o resultado; a
resposta escrita fica no chat. Respostas com dados particulares só vão para o Google se *Ajustes, Inteligência* permitir; senão ficam
só na tela. A voz se escolhe em *Ajustes, Voz e conversa*. No plano grátis, a busca do Google não entra (derruba a conversa por cota) e os dados podem ser
usados pelo Google para melhorar os produtos. Com caixa de som, conte com o cancelamento de eco do navegador;
com fone, ele não é preciso.

**Reuniões.** Na primeira visita do dia, ou pelo botão de atualizar: busca os eventos do último dia útil
até hoje, procura a transcrição nos anexos ou no Drive, baixa só o que mudou e chama a IA só quando a
transcrição, o modelo ou o perfil mudaram. A IA devolve JSON, e o código confere antes de salvar.

**Fontes da web.** Open-Meteo, AwesomeAPI e RSS do g1, TecMundo, Agência Brasil, IGN Brasil e Adrenaline,
todas sem chave.

## Estrutura

![Arquitetura do Jarvis](docs/visao-geral.svg)

Os diagramas da arquitetura (visão geral, camadas, fluxos, escolha do modelo, voz e banco) estão em
[docs/arquitetura.md](docs/arquitetura.md). O caminho de cada funcionalidade, com as APIs e os prompts, está em
[docs/requisicoes.md](docs/requisicoes.md).

```
src/
  app/          rotas; o que só uma rota usa fica nela (components/, hooks/, utils/)
    (dashboard)/tarefas/     tela de tarefas e os filtros
    (dashboard)/ajustes/     telas de ajustes
    (dashboard)/reunioes/    reuniões e suas tarefas
  components/   interface usada em mais de uma tela
    (raiz)        botão, campos, Select, seção, área, navegação, perfil
    today/        Hoje: foco, dia, anotação, fechamento
    show/         apresentação
    chat/         conversa
    tasks/        linha de tarefa, edição, proposta, áreas, semana
    info/         clima, cotações, e-mail e notícias
    voice/        o reator
  context/      estado compartilhado: dados do dia, proposta e um contexto por formulário
  hooks/        hooks do navegador: voz, escuta, conversa, apresentação, tarefas e useQuery (use-fetch-*)
  actions/      server actions
  services/     só requisições HTTP, com axios: Google (SDK oficial), Gemini, Ollama, Notion,
                clima, cotações, busca; api-internal.ts e internal/ chamam as rotas /api do navegador
  lib/          regras do servidor (ai, jarvis, tasks, focus, notion, sync, voice, dashboard),
                banco, sessão e env; query-client.ts é o cache do servidor (TanStack Query);
                os arquivos com banco, chaves ou Node levam import "server-only": importados
                no navegador, o build falha
  browser/      só navegador: áudio, microfone, escuta local e a sessão ao vivo
  utils/        funções puras (datas, textos), consts/query-keys.ts e validations/ com os schemas Zod
  @types/       tipos compartilhados (dados do dia, IA, Google, atualização)
prisma/         modelo do banco e migrações
scripts/        linha de comando
```

Next.js 16, TypeScript, Tailwind CSS 4, Prisma com SQLite, Zod, React Hook Form, TanStack Query, axios, Radix Select e dayjs.
