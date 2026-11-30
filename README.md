# J.A.R.V.I.S. — central pessoal

Ponto diário com todas as suas tarefas (trabalho, faculdade, projetos, pessoal),
sincronizadas de uma base do **Notion**, junto com a agenda do Google Calendar,
as reuniões analisadas por IA local (Ollama), o clima e as cotações. Ao abrir,
o Jarvis fala o que você precisa fazer; na primeira abertura do dia, faz o
briefing completo (horário, clima, dólar, dia e semana). Visual em preto AMOLED.

## Jarvis

- **Notion:** crie uma integração interna em https://www.notion.so/profile/integrations,
  compartilhe a base de tarefas com ela (••• → Conexões) e conecte pela tela
  **Integrações** do app: cole o token, escolha a base e clique em *Conectar*. O token
  fica só no banco local. (Alternativa: `NOTION_TOKEN` e `NOTION_DATABASE_ID` no `.env`,
  usados quando não há conexão salva pela tela.) As propriedades são detectadas sozinhas
  (título, Status, Quando, Prazo, Área, Prioridade, Esforço); se a sua base usar outros
  nomes, defina `NOTION_PROP_*`. Marcar uma tarefa como feita na central também a
  conclui no Notion.
- **Voz:** dois motores, escolhidos no painel *Briefing*:
  - **Jarvis local** (padrão): [Piper](https://github.com/rhasspy/piper), TTS de código
    aberto que roda offline no seu computador, com um efeito de "IA" aplicado no navegador.
    Instale com `npm run voice:install` (baixa o programa e a voz `pt_BR-faber-medium`,
    ~85 MB, para `.voice/`) e reinicie o servidor. Troque a voz com `PIPER_VOICE`.
  - **Navegador:** Web Speech API. No Microsoft Edge aparecem as vozes neurais
    "Online (Natural)", que o Jarvis escolhe sozinho quando existem.

  Se a voz local falhar, ele continua com a do navegador. O navegador só deixa a página
  falar depois de um clique, por isso a central abre com o botão *Inicializar*.
- **Clima e cotações:** Open-Meteo e AwesomeAPI, sem chave. Ajuste `WEATHER_CITY`
  (ou `WEATHER_LAT`/`WEATHER_LON`).

## Tecnologias

Next.js 16 · TypeScript · Tailwind CSS 4 · shadcn/ui · Prisma + SQLite · dayjs · Zod · Ollama

## Como rodar

1. `npm install` (já gera o client do Prisma)
2. Copie `.env.example` para `.env.local` e preencha.
3. `npm run db:migrate` para criar o banco em `.data/assistente.db`.
4. Ollama rodando com o modelo do `AI_MODEL` (`npm run models` ajuda a instalar).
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
  services/google/             Calendar, Drive e OAuth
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
