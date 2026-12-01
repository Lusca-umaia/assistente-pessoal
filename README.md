# J.A.R.V.I.S. — assistente de reuniões

Dashboard pessoal que junta a agenda do Google Calendar, as transcrições das
reuniões (Google Meet, salvas no Drive) e as suas tarefas. Uma IA que roda no
próprio computador (Ollama) resume as reuniões, separa as tarefas que são suas
e monta uma sugestão para o dia. Ao abrir, o Jarvis apresenta o dia em voz alta.

## Tecnologias

Next.js 16 · TypeScript · Tailwind CSS 4 · shadcn/ui · Prisma + SQLite · Zod · Ollama

## Como rodar

1. `npm install` (já gera o client do Prisma)
2. Copie `.env.example` para `.env.local` e preencha as credenciais do Google.
3. `npm run db:migrate` para criar o banco em `.data/assistente.db`.
4. Instale o [Ollama](https://ollama.com) e baixe o modelo: `ollama pull qwen3.5:9b`.
5. `npm run dev` e acesse http://localhost:3000.

Google Cloud Console: credencial **Aplicativo da Web** com o URI de redirecionamento
`http://localhost:3000/api/auth/google/callback`, e as APIs Calendar e Drive ativas.

Opcional: `npm run voice:install` instala a voz local do Jarvis (Piper). Sem ela,
ele fala com a voz do navegador.

## Telas

| Tela | O que mostra |
| --- | --- |
| **Hoje** | Apresentação falada; depois, o foco do momento, a agenda, as reuniões recentes, a sugestão do dia e as observações |
| **Tarefas** | Cadastrar (escrevendo ou pedindo à IA), atrasadas, de hoje, próximos dias e sem data |
| **Reuniões** | Reuniões dos últimos 30 dias, cada uma com o próximo passo: buscar transcrição → gerar resumo → ver resumo |
| **Semana** | Os próximos 7 dias, um por linha |
| **Configurações** | Ligar e desligar Google, IA, voz, clima, cotações, notícias e busca na web |

No primeiro acesso há um **pré-cadastro** (nome, apelidos, cargo, time, projetos).
A IA usa isso para escrever do seu ponto de vista e listar só as tarefas que são suas.

## Como funciona

### Resumo de uma reunião (`src/services/sync/sync.ts`)

1. O app lê a agenda no Google Calendar.
2. Procura a transcrição nos anexos do evento (onde o Meet coloca) e, se não achar, no Drive pelo título.
3. Manda o texto para a IA com o perfil do usuário (`src/services/ai/prompts.ts`).
4. A IA devolve um JSON (resumo, assuntos, decisões, suas tarefas, pendências), validado com Zod.
5. O app salva no banco. A IA nunca grava nada sozinha.

Isso roda por reunião (botão **Gerar resumo**) ou para todas de uma vez (**Atualizar**).
Uma reunião só é reanalisada se a transcrição, o modelo ou o perfil mudarem.

### Apresentação (`src/services/jarvis/briefing.ts`)

As falas de cada seção são frases montadas com os dados (`facts.ts`), então não
dependem da IA e não erram números. A IA escreve só uma frase de abertura, sobre
o que mais importa no dia.

### Chat (`src/services/jarvis/chat.ts`)

Três passos: a IA classifica a pergunta (o seu dia, uma notícia, a web ou conversa),
o app busca o material e a IA responde com base nele.

### Tarefas (`src/actions/tasks.ts`)

As tarefas vêm das reuniões ou são cadastradas na página Tarefas. "Pedir à IA"
transforma um texto livre numa lista que você confere antes de salvar
(`src/services/tasks/draft.ts`). O **Foco agora** é por regra (`src/services/focus/plan.ts`):
a atrasada mais antiga, depois as de hoje, depois as sem data.

## Estrutura

```
src/
  app/                    rotas: cada página tem page · context · actions · types
    (auth)/               login e pré-cadastro
    (dashboard)/          Hoje, Tarefas, Reuniões, Semana, Configurações
    api/                  login Google, chat, roteiro e voz
  components/             componentes compartilhados (e ui/ do shadcn)
  actions/                Server Actions usadas em várias telas
  lib/                    prisma, sessão, datas, env
  services/
    ai/                   chamada ao Ollama, prompts e schemas das respostas
    google/               OAuth, Calendar e Drive
    sync/                 agenda → transcrições → resumos → sugestão do dia
    jarvis/               apresentação, chat e persona
    tasks/                rascunho de tarefas pela IA
    focus/                foco do momento e linha do tempo do dia
    news/ world/ voice/   notícias, clima e cotações, voz local
prisma/schema.prisma      modelo do banco
```

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run db:migrate` | aplica mudanças do `schema.prisma` no banco |
| `npm run db:studio` | abre o Prisma Studio para ver os dados |
| `npm run sync` | atualização sem navegador (para o Agendador de Tarefas) |
| `npm run models` | gerencia os modelos do Ollama |
| `npm run voice:install` | instala a voz local do Jarvis (Piper) |
