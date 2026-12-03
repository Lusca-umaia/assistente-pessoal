# Arquitetura do Jarvis

Como as partes se ligam, o que roda neste computador e o que vai para fora. Os diagramas são em
[Mermaid](https://mermaid.js.org) e aparecem desenhados no GitHub.

![Arquitetura do Jarvis: o caminho de uma pergunta falada, de 1 a 9, e a conversa ao vivo, A e B](visao-geral.svg)

- [Visão geral](#visão-geral)
- [Camadas do código](#camadas-do-código)
- [Carregar o dia](#carregar-o-dia)
- [Apresentação do dia](#apresentação-do-dia)
- [Pergunta ou comando](#pergunta-ou-comando)
- [Tarefas: da fala ao banco](#tarefas-da-fala-ao-banco)
- [Conversa ao vivo](#conversa-ao-vivo)
- [Qual modelo responde](#qual-modelo-responde)
- [Voz e escuta](#voz-e-escuta)
- [Banco de dados](#banco-de-dados)
- [Privacidade](#privacidade)

O resumo por funcionalidade, com as APIs e os prompts de cada uma, está em [requisicoes.md](requisicoes.md).

## Visão geral

Um app Next.js que roda no computador da pessoa. O navegador mostra as telas, toca a voz e capta o
microfone; o servidor junta os dados, guarda tudo no SQLite e fala com os modelos e serviços. O que é
pesado (modelo de linguagem, vozes e escuta) roda em processos próprios, também aqui.

```mermaid
flowchart TB
  pessoa(("Pessoa"))

  subgraph local["Este computador"]
    direction LR
    subgraph navegador["Navegador"]
      direction TB
      telas["Telas<br/>Hoje, Tarefas, Reuniões, Ajustes"]
      audio["Voz e microfone<br/>Web Audio, captura a 16 kHz"]
    end
    subgraph servidor["Servidor Next.js"]
      direction TB
      rotas["Páginas, rotas /api<br/>e server actions"]
      services["lib/ e services/<br/>regras e requisições"]
    end
    subgraph pesado["Processos locais"]
      direction TB
      db[("SQLite<br/>.data/assistente.db")]
      ollama["Ollama<br/>modelo local"]
      workers["Vozes Kokoro, Chatterbox, Piper<br/>e escuta Parakeet"]
    end
  end

  subgraph internet["Internet"]
    direction LR
    live["Gemini Live<br/>voz ao vivo"]
    gemini["Gemini API<br/>conversa e textos"]
    notion["Notion<br/>cópia opcional das tarefas"]
    google["Google<br/>login, Agenda, Drive, Gmail"]
    web["Open-Meteo, AwesomeAPI,<br/>RSS, Google Notícias, Wikipédia"]
  end

  pessoa <--> telas
  pessoa <--> audio
  telas <--> rotas
  audio <--> rotas
  rotas --> services
  services <--> db
  services <--> ollama
  services <--> workers
  services <--> gemini
  services <--> notion
  services <--> google
  services --> web
  audio <-. "WebSocket direto,<br/>token de uso único" .-> live

  classDef ext fill:#1d2a33,stroke:#38d6ff,color:#e8eef1
  classDef here fill:#18221a,stroke:#6fd08c,color:#e8eef1
  class gemini,live,notion,google,web ext
  class db,ollama,workers here
```

A única ligação do navegador com a internet é a conversa ao vivo: o servidor cria um token de uso
único, e o áudio vai direto ao Google. As chaves nunca saem do servidor.

## Camadas do código

Cada camada só conhece a de baixo. As regras ficam em `lib/`, sem interface, para servirem tanto
às telas quanto à linha de comando. `services/` só faz requisições HTTP para fora.

```mermaid
flowchart TB
  app["app/<br/>rotas: cada página busca os dados e entrega a uma tela;<br/>o que só a rota usa fica nela"]
  actions["actions/<br/>server actions: gravar, desfazer,<br/>ajustes, tarefa nova pela IA"]
  components["components/<br/>telas e peças: today, show, chat, tasks, info…"]
  context["context/ e hooks/<br/>dados do dia, um contexto por formulário,<br/>voz, escuta, conversa"]
  validations["utils/validations/<br/>schemas Zod: tarefa, área, perfil"]
  lib["lib/<br/>regras: ai, jarvis, tasks, focus, notion,<br/>sync, voice, dashboard; banco e sessão"]
  services["services/<br/>HTTP: Google, Gemini, Ollama,<br/>Notion, clima, cotações, busca"]
  prisma[("prisma/<br/>schema e migrações")]
  scripts["scripts/<br/>sync, modelos, instalar vozes,<br/>workers de voz e escuta"]

  app --> components
  app --> lib
  components --> context
  context --> actions
  context --> validations
  actions --> validations
  actions --> lib
  lib --> services
  lib --> prisma
  scripts --> lib
```

| Pasta | O que tem |
| --- | --- |
| `lib/jarvis` | conversa (`chat.ts`), comandos por regra, apresentação (`story.ts`, `weave.ts`, `script.ts`), e-mails úteis |
| `lib/tasks` | entender pedidos (`parse.ts`, `dates.ts`), deduzir prioridade, esforço e duração (`infer.ts`), planejar com a IA (`planner.ts`), distribuir na semana (`arrange.ts`), gravar e desfazer (`apply.ts`, `store.ts`) |
| `lib/focus` | o que fazer agora (`plan.ts`) e fechar o dia (`closing.ts`) |
| `lib/ai` | escolha do modelo (`model.ts`), fila de prioridade (`priority.ts`), prompts e perfil |
| `lib/notion`, `lib/sync` | sincronização e esquema da base; agenda e reuniões, com transcrição |
| `lib/voice` | vozes e escuta locais, cada uma num processo próprio |
| `browser/` | só no navegador: áudio, microfone, escuta local e a sessão com o Gemini Live |
| `server-only` | marca `lib/prisma`, `lib/env`, `lib/session`, o cache e os `services/` do servidor; um componente do navegador que chegue neles quebra o build. Os scripts rodam com `tsx --conditions=react-server` |
| `services/` | requisições com axios: `google/` (SDK oficial), `ai/` (Gemini, Gemini Live, Ollama; respostas em stream pelo adaptador fetch), `notion/client.ts`, `world/`, `search/web.ts`, `http.ts`; no navegador, `api-internal.ts` e `internal/` (rotas /api) |
| `lib/query-client.ts` | cache do servidor com TanStack Query (`cachedQuery`): clima, cotações, Gmail, Notion, roteiro e triagem da IA |
| `context/query-provider.tsx`, `hooks/use-fetch-*` | TanStack Query no navegador: vozes, escuta local e triagem dos e-mails |
| `context/` | `dashboard-context` (dados do dia), `proposal-context` e um contexto por formulário com React Hook Form + Zod: `form-task-context`, `form-profile-context`, `form-area-context`, `form-gemini-context`, `form-notion-context` |
| `utils/validations` | `task-schema.ts` (tarefa, proposta, tarefa de reunião), `area-schema.ts`, `profile-schema.ts`, `ai-schema.ts`, `notion-schema.ts`: os mesmos schemas validam o formulário e a server action |

## Carregar o dia

Toda página de dentro carrega o mesmo `DashboardData` (`lib/dashboard/load.ts`). O que vem de fora
tem prazo: se o Notion ou o clima demorarem, a página segue com o que já está no banco.

```mermaid
sequenceDiagram
  autonumber
  participant N as Navegador
  participant P as Página (app/)
  participant L as loadDashboard
  participant DB as SQLite
  participant X as Notion, Agenda, Gmail
  participant W as Clima, cotações, notícias

  N->>P: abre /
  P->>L: usuário da sessão
  par atualiza o que estiver velho
    L->>X: sincroniza (espera até 4 s)
    X-->>DB: tarefas e eventos
  and busca o mundo
    L->>W: com timeout e cache
  end
  L->>DB: tarefas, reuniões, anotação, fechamentos
  L-->>P: DashboardData
  P-->>N: HTML + dados para as telas
```

## Apresentação do dia

Uma seção por vez. O texto vem do servidor (`/api/jarvis/script`); um modelo grande escreve os blocos
principais, e o resto é costurado por regra. Número que não está nos dados troca a fala pela versão por
regra.

```mermaid
sequenceDiagram
  autonumber
  participant S as useShow (navegador)
  participant R as /api/jarvis/script
  participant J as story, weave, script
  participant M as Modelo (Gemini ou local)
  participant V as Voz

  loop cada seção
    S->>R: passo (clima, agenda, tarefas…)
    R->>J: dados do dia
    J->>M: escreve os destaques
    M-->>J: texto
    J-->>R: falas conferidas + resumos
    R-->>S: roteiro
    S->>V: fala linha a linha
    Note over S,V: a voz é a do Google (ao vivo) se estiver disponível,<br/>senão a deste computador
    V-->>S: terminou, ou foi interrompida
  end
```

Falar com o Jarvis no meio pausa a apresentação, que continua da linha em que parou.

A ordem das partes vem de `orderSteps` (`lib/jarvis/order.ts`), calculada no navegador e mandada com
cada pedido, para a fala ligar as partes vizinhas de verdade. O servidor aceita a ordem se ela tiver os
mesmos passos de agora (`trustedOrder`); senão, calcula a dele. As deixas e os conectivos olham de onde
a fala vem (`hooksAfter` e `connectivesFor` em `weave.ts`), porque "com o tempo resolvido" só serve
depois do clima.

Cada roteiro traz um `highlight`, o destaque projetado acima da seção. O `useShow` guarda o que já foi
dito da parte em cena (`heard`), e a tela das tarefas e da agenda mostra cada linha quando ela é citada
(`mentioned` em `lib/jarvis/mention.ts`, por palavras do título).

Depois de escrita, cada parte pode ganhar um conectivo no começo (`withConnective` em `weave.ts`, em
metade das passagens). O encerramento termina com a frase estoica do dia (`stoic.ts`), que vai também
para a tela. A reunião anterior de cada compromisso (`previousMeetings` em `lib/jarvis/meetings.ts`)
entra nos dados do dia e só vai para o Gemini se ele puder ler reuniões.

## Pergunta ou comando

Primeiro a regra: comandos conhecidos ("pula", "conclui essa", "adia para sexta", "cria uma
tarefa…") são executados na hora, sem IA (`lib/jarvis/commands.ts`, `hooks/use-commands.ts`).
O resto vai para a conversa, que escolhe de onde tirar a resposta.

```mermaid
flowchart TB
  entrada["Fala ou texto"] --> parse{"É comando?<br/>(regra)"}
  parse -- sim --> executa["Executa aqui<br/>e responde por regra"]
  parse -- não --> chat["/api/jarvis/chat"]
  chat --> rota{"De onde vem<br/>a resposta?"}
  rota --> dia["dia:<br/>dados de hoje"]
  rota --> noticia["noticia_da_tela:<br/>texto da matéria"]
  rota --> buscar["buscar_noticias:<br/>Google Notícias"]
  rota --> email["email:<br/>caixa de entrada"]
  rota --> enciclopedia["enciclopedia:<br/>Wikipédia"]
  rota --> conversa["conversa"]
  rota --> tarefas["tarefas:<br/>proposta de mudança"]
  dia & noticia & buscar & email & enciclopedia & conversa --> resposta["Resposta em streaming,<br/>com as fontes"]
  tarefas --> proposta["Proposta na tela"]
```

Enquanto a pessoa pergunta, o que roda ao fundo no modelo local (resumos de reunião, por exemplo)
espera a vez (`lib/ai/priority.ts`).

## Tarefas: da fala ao banco

Nada é gravado sem confirmação. A IA só propõe criar ou mudar o Quando, com opções de uma lista
fechada, e não calcula datas: copia o que foi dito, e a data é resolvida por regra. O servidor confere
tudo de novo ao gravar, e cada mudança fica registrada para desfazer. As tarefas moram no SQLite; o
Notion, se conectado, recebe a cópia depois da resposta, sem a tela esperar.

```mermaid
sequenceDiagram
  autonumber
  actor P as Pessoa
  participant C as Comandos (regra)
  participant F as Ficha "Entendi assim"
  participant A as draftTaskAction
  participant IA as planner.ts + modelo
  participant AP as applyProposal
  participant DB as SQLite
  participant N as Notion (opcional)

  P->>C: "cria uma tarefa entregar o trabalho de Script sexta"
  C->>F: rascunho por regra, na hora<br/>(título, datas, dedução por palavras)
  C->>A: o mesmo pedido
  A->>IA: título, área, quando, prazo,<br/>prioridade, esforço e duração pelo tipo
  IA-->>A: ações em JSON (lista fechada)
  A-->>F: troca o rascunho, se a pessoa não mexeu
  Note over F: o que foi deduzido aparece marcado,<br/>com o motivo
  P->>F: confirma (ou corrige antes)
  F->>AP: proposta
  AP->>AP: confere de novo (zod, opções, datas)
  AP->>DB: cria ou remarca a tarefa (TaskItem)
  AP->>DB: TaskChange (para desfazer)
  AP-->>P: pronto, com desfazer
  AP-)N: depois da resposta: cria ou atualiza a página
```

Pedidos livres pelo chat ("tenho que estudar para a prova de CG na quinta") chegam ao mesmo
`planner.ts` pela rota `tarefas` da conversa.

## Conversa ao vivo

Com a voz do Google em primeiro lugar, o navegador abre um WebSocket com o Gemini Live. Ele lê a
apresentação, ouve o tempo todo e para quando a pessoa fala. Os comandos continuam sendo reconhecidos
por regra, no app. Para tarefas, o Gemini chama funções com campos tipados (criar, editar, apagar,
concluir, adiar), com as opções da pessoa como lista fechada; o app confere e mostra a proposta. Para o que
não está nos dados do dia, ele chama `consultar_central` e a central responde.

No chat não há funções: cada etapa pede um JSON num formato fixo (Zod convertido em JSON Schema), o que
funciona igual no Ollama, em servidores compatíveis com a OpenAI e no Gemini, inclusive com modelos
pequenos. A IA devolve dados; quem decide o que gravar é o app.

```mermaid
sequenceDiagram
  autonumber
  participant N as Navegador (LiveSession)
  participant S as /api/live
  participant G as Gemini Live
  participant C as Central (chat e comandos)

  N->>S: abrir conversa
  S->>G: auth_tokens com a chave (só no servidor)
  S-->>N: token de uso único, instruções do dia e funções (com as opções da pessoa)
  N->>G: WebSocket: setup (voz, instruções, funções)
  N->>G: "LEIA: texto da seção"
  G-->>N: áudio 24 kHz + transcrição
  N->>G: microfone 16 kHz, sempre aberto
  G-->>N: ACTIVITY_START, interrompido
  Note over N: o app confere o que foi dito:<br/>se for comando, executa e cala a resposta do Gemini
  G-->>N: toolCall editar_tarefa(tarefa, prioridade, prazo...)
  Note over N: confere com as opções e abre a proposta na tela
  N->>G: toolResponse "Preparei: ... diga confirma"
  G-->>N: toolCall consultar_central(pergunta)
  N->>C: mesma conversa do chat
  C-->>N: resposta (particular só se permitido)
  N->>G: toolResponse
  G-->>N: fala o resultado
  Note over N: a apresentação retoma da linha interrompida
```

Se a conversa não abrir ou cair (sem chave, cota, rede, microfone), o app volta para a voz deste
computador e não tenta de novo sozinho naquela página.

## Qual modelo responde

`getModel` (`services/ai/model.ts`) decide a cada pedido, pela escolha em *Ajustes, Inteligência*.

```mermaid
flowchart TB
  pedido["Pedido de IA<br/>(conversa, apresentação, tarefas,<br/>e-mails, reuniões)"] --> provedor{"Gemini escolhido<br/>em Ajustes?"}
  provedor -- não --> local["Modelo local (Ollama)"]
  provedor -- sim --> particular{"É particular<br/>(e-mails, reuniões)?"}
  particular -- "sim, e não liberado" --> local
  particular -- não --> limite{"Tarefas: passou do<br/>limite do dia?"}
  limite -- sim --> reserva["Local, se a reserva<br/>estiver ligada"]
  limite -- não --> chave{"Há chave<br/>do Gemini?"}
  chave -- não --> reserva
  chave -- sim --> gemini["Gemini<br/>(com o local de reserva)"]
```

Com a voz avançada (Chatterbox) ligada, a placa de vídeo fica com ela e o modelo local sai de cena: onde
ele entraria, não há IA, e tudo depende do Gemini.

## Voz e escuta

```mermaid
flowchart LR
  texto["Texto a falar"] --> google{"Voz do Google<br/>disponível?"}
  google -- sim --> live["Gemini Live<br/>(navegador ↔ Google)"]
  google -- não --> motor{"Motor em Ajustes"}
  motor -- "deste computador" --> tts["/api/tts"]
  tts --> chatter["Chatterbox<br/>(placa de vídeo)"]
  tts --> kokoro["Kokoro<br/>(processador)"]
  tts --> piper["Piper"]
  chatter -. falhou .-> piper
  kokoro -. falhou .-> piper
  motor -- navegador --> webspeech["Web Speech API"]

  mic["Microfone"] --> aberto{"Conversa ao vivo<br/>aberta?"}
  aberto -- sim --> live
  aberto -- não --> escuta{"Escuta em Ajustes"}
  escuta -- "deste computador" --> stt["/api/stt → Parakeet<br/>(só os trechos com fala)"]
  escuta -- navegador --> webrec["Reconhecimento do navegador"]
```

Cada voz e a escuta rodam num processo próprio (`scripts/*-worker.mjs`), para não travar o servidor.

## Banco de dados

SQLite pelo Prisma. As tarefas (`TaskItem`) e as áreas (`Area`) moram aqui. Com o Notion conectado,
cada tarefa guarda a página espelhada (`notionPageId`) e se ainda falta enviar alguma mudança
(`notionDirty`). A sessão guarda só o hash do token.

```mermaid
erDiagram
  User ||--o{ Session : "entra com"
  User ||--o{ Meeting : "tem"
  Meeting ||--o{ Transcript : "tem"
  Meeting ||--o{ Task : "gera"
  User ||--o{ Task : "tarefas de reunião"
  User ||--o{ TaskItem : "tarefas"
  User ||--o{ Area : "áreas"
  Task |o--o| TaskItem : "levada para"
  User ||--o{ TaskChange : "mudanças, para desfazer"
  User ||--o{ IntegrationSetting : "liga e configura"
  User ||--o{ DailyNote : "anotação do dia"
  User ||--o{ DailyClosing : "fechamento do dia"
  User ||--o{ AiUsage : "uso diário da IA"
  User ||--o{ SyncRun : "atualizações"

  User {
    int id
    string googleId
    string tone
    json restDays
    json areaOrder
  }
  TaskItem {
    string title
    string statusGroup
    string area
    string scheduledDate
    string dueDate
    string notionPageId
    bool notionDirty
  }
  Area {
    string name
    string color
  }
  TaskChange {
    string kind
    string origin
    string before
    string after
  }
  Meeting {
    string date
    json topics
    json decisions
    json pendingItems
  }
```

## Privacidade

| Dado | Fica aqui | Vai para fora |
| --- | --- | --- |
| Tarefas, áreas, reuniões, anotações | SQLite | Notion (tarefas e áreas), só se conectado; Gemini só se ele for o modelo escolhido |
| E-mails e transcrições | resumos na memória | Gemini só se *Ajustes, Inteligência* permitir |
| Áudio do microfone | escuta local (Parakeet) | Google, enquanto a conversa ao vivo estiver aberta, ou o navegador, se escolhido |
| Chaves e tokens | SQLite, só no servidor | nunca vão ao navegador; a conversa ao vivo usa um token de uso único |
| Sessão | hash do token | — |
