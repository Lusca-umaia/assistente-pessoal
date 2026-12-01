# J.A.R.V.I.S. — central pessoal

Ponto diário com todas as suas tarefas (trabalho, faculdade, projetos, pessoal),
sincronizadas de uma base do **Notion**, junto com a agenda do Google Calendar, os
e-mails do **Gmail**, as reuniões analisadas por IA local (Ollama), as notícias, o
clima e as cotações. Ao iniciar, a tela está vazia: o Jarvis apresenta uma seção por
vez, com a fala escrita pela IA, e cada seção surge com animação e som enquanto as
anteriores se reposicionam. Visual em preto AMOLED.

## Jarvis

- **Integrações:** a tela *Integrações* reúne tudo o que o Jarvis usa (Google Agenda, Google
  Drive, Gmail, Notion, IA, voz local, clima, cotações, notícias e busca na web), com a
  situação de cada uma e os botões *Conectar* e *Desconectar*. O que está desligado sai da
  central, do briefing e do chat. O estado fica em `IntegrationSetting`; sem registro, vale o
  padrão (tudo ligado, menos o Gmail).
- **Apresentação:** saudação, clima, mercado, tarefas, agenda, semana, e-mails, notícias
  (tecnologia, política, economia e games) e uma mensagem final. A fala de cada seção é
  escrita pela IA só com os dados da seção; se ela inventar um número ou estiver fora do
  ar, entra um texto montado com os próprios dados. Seta para a direita pula a seção,
  Esc encerra e mostra tudo.
- **Mesa de trabalho:** depois da apresentação, as seções se recolhem em chips no topo (clima,
  mercado, e-mails, notícias e semana) e ficam o **Foco agora**, as tarefas de hoje e o dia em
  linha do tempo, com as tarefas sugeridas nos horários livres. A escolha do foco é por regra
  (`src/services/focus/plan.ts`): prazo, atraso, prioridade, andamento, esforço e o tamanho da
  janela livre. *Trocar* mostra outra tarefa; *Adiar* muda o dia para amanhã no Notion. Semana,
  frentes, tarefas sem data, observações e análise da IA ficam em *Planejar*.
- **Fechamento do dia:** pelo botão da lua, dizendo "fecha o dia" ou pelo convite que aparece
  depois do fim do expediente. Mostra o que foi feito, sugere um dia para o que sobrou
  (`src/services/focus/closing.ts`: prazo, fim de semana e até 6 h por dia) e prepara o próximo
  dia com a agenda. Nada muda antes de *Fechar* ou "confirma", e dá para desfazer. A tarefa
  escolhida em *Começar por* ganha peso no foco do dia seguinte.
- **Chat:** clique no microfone (ou barra de espaço), escreva, ou ligue o modo mãos livres
  e diga "Jarvis, ...". Perguntar no meio da apresentação pausa a fala, e ela continua de
  onde parou. O Jarvis responde com os dados do seu dia, a matéria da notícia, o Google
  Notícias, a Wikipédia e os seus e-mails, e mostra as fontes. O reconhecimento de fala é
  do navegador (Chrome e Edge) e processa o áudio na nuvem deles.
- **Tarefas no formato da sua base:** o Jarvis usa Tarefa, Status, Área, Quando, Prazo, Prioridade,
  Esforço e Recorrência, detectados pelo tipo e pelo nome, e as mesmas regras das visões: "Hoje"
  vale pelo Quando ou pelo Prazo, e recorrentes sem dia ficam à parte. Não mexe em Notas, em
  relações, nem nas diárias criadas por modelo do Notion. As tarefas de reunião têm o mesmo
  formato e podem ser levadas para lá.
- **Criar e remarcar tarefas:** pelo botão +, por comando ("cria uma tarefa CG AP3 para sexta,
  prazo dia 10") ou por pedido livre ("distribui os trabalhos da faculdade, sem pesar a quarta").
  Tudo vira uma proposta para conferir, e só grava depois de *Criar* ou "confirma"; dá para
  desfazer. Comandos são interpretados por regra (`src/services/tasks/parse.ts`) e os dias são
  escolhidos por regra (`arrange.ts`: prazo, agenda, fim de semana e o que já está marcado).
- **Limites da IA nas tarefas** (`src/services/tasks/planner.ts`): ela só propõe criar e mudar o
  Quando, entre tarefas e opções de uma lista fechada, e não calcula datas: devolve o que foi dito
  e o código resolve. O servidor confere tudo de novo e recusa opção que não existe na base. Há um
  limite diário de pedidos ao Gemini (em **Integrações → IA**) e de mudanças vindas da IA.
- **Comandos por voz ou texto:** "conclui essa", "conclui o relatório", "adia para sexta",
  "cria uma tarefa…", "organiza a semana", "remarca as atrasadas", "encaixa o artigo",
  "troca de tarefa", "desfaz", "mostra as notícias", "fecha", "abre o planejar", "fecha o dia", "sincroniza",
  "repete a apresentação" e, durante ela, "pula", "para" e "continua". São reconhecidos por
  regra (`src/services/jarvis/commands.ts`), sem IA; o que não é comando vira pergunta. Se o
  nome servir para mais de uma tarefa, o Jarvis pergunta qual delas antes de mudar algo.
- **Gmail (opcional, somente leitura):** ative a Gmail API no mesmo projeto do Google Cloud
  e conecte em **Integrações**. Na tela de consentimento em modo de teste, seu e-mail
  precisa estar em *Usuários de teste*.
- **E-mails úteis:** a IA lê os não lidos mais recentes da caixa principal (até 20), separa os
  que pedem atenção e resume só esses (até 5), na tela, na apresentação e no chat
  (`src/services/jarvis/emails.ts`). A primeira leitura leva cerca de um minuto; depois, só os
  e-mails novos. Os outros ficam a um clique. Nada é alterado no Gmail, e os
  resumos ficam só na memória do servidor.
- **Personalidade:** o prompt de sistema do Jarvis está em `src/services/jarvis/persona.ts` e
  vale para a apresentação e para o chat. Em *Ajustes de voz* você escolhe ser chamado pelo
  nome, de "senhor", de "senhora" ou alternando.
- **Modelo da IA:** em **Integrações → IA → Ajustar**, escolha o modelo deste computador
  (Ollama) ou o **Gemini** (chave do Google AI Studio, guardada no banco local). Por padrão,
  e-mails e transcrições não vão para o Gemini, e o modelo local assume se ele falhar. O que
  muda entre os dois está em `src/services/ai/profile.ts` (tamanho do contexto, triagem em
  lote, apresentação em um pedido só, estilo do prompt) e `src/services/ai/tuning.ts`
  (temperatura, raciocínio e limites por tipo de tarefa).
- **Roteiro da apresentação:** uma fala só, em que cada parte entrega a próxima, do mais perto
  para o mais longe (seu dia, a caixa de entrada, o mundo) e de volta ao que define o dia. Um
  modelo grande escreve dois blocos contínuos a partir dos destaques e ligações de
  `src/services/jarvis/story.ts`; um pequeno só resume as notícias, e a costura é por regra
  (`weave.ts`), com frases que mudam com os dados e com a data. Fala com número que não está
  nos dados, por extenso ou que anuncia a seção é trocada pela versão por regra.
- **Prioridade da conversa:** o modelo local atende um pedido por vez. Quando você pergunta
  algo, as falas e a triagem que rodam ao fundo param e recomeçam depois
  (`src/services/ai/priority.ts`).
- **Notícias:** RSS do g1, TecMundo, Agência Brasil, IGN Brasil e Adrenaline
  (`src/services/news/news.ts`). Título e imagem vêm da fonte; o resumo é da IA.
- **Notion:** crie uma integração interna em https://www.notion.so/profile/integrations,
  compartilhe a base de tarefas com ela (••• → Conexões) e conecte pela tela
  **Integrações** do app: cole o token, escolha a base e clique em *Conectar*. O token
  fica só no banco local. (Alternativa: `NOTION_TOKEN` e `NOTION_DATABASE_ID` no `.env`,
  usados quando não há conexão salva pela tela.) As propriedades são detectadas sozinhas
  (título, Status, Quando, Prazo, Área, Prioridade, Esforço); se a sua base usar outros
  nomes, defina `NOTION_PROP_*`. Marcar uma tarefa como feita na central também a
  conclui no Notion.
- **Voz:** dois motores, escolhidos nos ajustes da barra do Jarvis:
  - **Jarvis local** (padrão): [Piper](https://github.com/rhasspy/piper), TTS de código
    aberto que roda offline no seu computador, com um efeito de "IA" aplicado no navegador.
    Baixe, ouça e escolha a voz em *Integrações*, *Voz local*, ou use `npm run voice:install`
    (programa e voz em `.voice/`). Vozes do catálogo oficial do Piper: Faber, Cadu e Jeff
    ([NabuCasa/voice-datasets](https://github.com/NabuCasa/voice-datasets), CC0) e Edresson
    ([TTS-Portuguese-Corpus](https://github.com/Edresson/TTS-Portuguese-Corpus), CC BY 4.0).
    `PIPER_VOICE` define a voz padrão.
  - **Navegador:** Web Speech API. No Microsoft Edge aparecem as vozes neurais
    "Online (Natural)", que o Jarvis escolhe sozinho quando existem.

  Se a voz local falhar, ele continua com a do navegador. O navegador só deixa a página
  falar depois de um clique, por isso a central abre com o botão *Iniciar Jarvis*.
- **Clima e cotações:** Open-Meteo e AwesomeAPI, sem chave. Troque a cidade em
  *Integrações*, ou defina o padrão com `WEATHER_CITY` (ou `WEATHER_LAT`/`WEATHER_LON`).

## Tecnologias

Next.js 16 · TypeScript · Tailwind CSS 4 · shadcn/ui · Prisma + SQLite · dayjs · Zod · Ollama

## Como rodar

1. `npm install` (já gera o client do Prisma)
2. Copie `.env.example` para `.env.local` e preencha.
3. `npm run db:migrate` para criar o banco em `.data/assistente.db`.
4. Ollama instalado com o modelo do `AI_MODEL` (`npm run models` ajuda a instalar). Se
   estiver desligado, o app o liga sozinho (`OLLAMA_AUTOSTART=0` desativa).
5. `npm run dev` e acesse http://localhost:3000.

No primeiro acesso você faz o **pré-cadastro** (nome, apelidos, cargo, time,
projetos e preferências). A IA usa isso para escrever do seu ponto de vista e
listar só as tarefas que são suas.

Google Cloud Console: credencial **Aplicativo da Web** com o URI de redirecionamento
`http://localhost:3000/api/auth/google/callback`, e as APIs Calendar e Drive ativas.

## Estrutura

```
src/
  app/                         rotas (cada página com seus próprios arquivos)
    (auth)/login/
    (auth)/cadastro/           page · context (estado do formulário) · actions · types
    (dashboard)/               página "Hoje": page · context · actions · types · _components/
    (dashboard)/reunioes/      histórico e detalhe da reunião
    api/auth/google/           login com Google (OAuth)
  components/                  componentes compartilhados
  components/ui/               componentes do shadcn/ui
  actions/                     Server Actions usadas em várias páginas
  lib/                         prisma, sessão, datas (dayjs), env, utilitários
  services/google/             Calendar, Drive, Gmail e OAuth
  services/focus/              foco agora, encaixe das tarefas e fechamento do dia
  services/integrations/       o que está ligado e a situação de cada conexão
  services/jarvis/             roteiro falado, chat, comandos e buscas
  services/news/               notícias por tema (RSS)
  services/dashboard/          dados da central (página, roteiro e chat)
  services/ai/                 chamada ao modelo, prompts e schemas da resposta
  services/sync/               atualização diária (agenda → transcrições → IA → banco)
prisma/schema.prisma           modelo do banco
scripts/sync.ts                atualização pela linha de comando
```

**Padrão das páginas:** o `page.tsx` (servidor) busca os dados com o Prisma e
entrega ao `context.tsx`, que centraliza o estado e as ações da página e é
consumido pelos componentes com `useDashboard()` / `useProfileForm()`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run db:migrate` | aplica mudanças do `schema.prisma` no banco |
| `npm run db:studio` | abre o Prisma Studio para ver os dados |
| `npm run sync` | atualização sem navegador (para o Agendador de Tarefas) |
| `npm run models` | gerencia os modelos do Ollama |
| `npm run voice:install` | instala a voz local do Jarvis (Piper) |

Para adicionar componentes do shadcn: `npx shadcn@latest add <nome>`.

## Fluxo de atualização

Roda sozinho na primeira visita do dia ou pelo botão "Atualizar agora":

1. Busca os eventos do último dia útil até hoje (ignora recusados e cancelados).
2. Procura a transcrição nos anexos do evento e, se não houver, no Drive pelo título.
3. Baixa só arquivos que mudaram.
4. Chama a IA só quando a transcrição, o modelo ou o seu perfil mudaram.
5. Gera a sugestão do dia quando agenda, tarefas, reuniões ou observações mudaram.

A IA só devolve JSON; a aplicação valida (Zod) e decide o que salvar.
