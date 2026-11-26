# Assistente de Reuniões

Dashboard pessoal que reúne a agenda do Google Calendar, encontra as transcrições
das reuniões no Google Drive e usa IA local (Ollama) para gerar resumos, as
**suas** tarefas e uma sugestão de organização do dia.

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

Para adicionar componentes do shadcn: `npx shadcn@latest add <nome>`.

## Fluxo de atualização

Roda sozinho na primeira visita do dia ou pelo botão "Atualizar agora":

1. Busca os eventos do último dia útil até hoje (ignora recusados e cancelados).
2. Procura a transcrição nos anexos do evento e, se não houver, no Drive pelo título.
3. Baixa só arquivos que mudaram.
4. Chama a IA só quando a transcrição, o modelo ou o seu perfil mudaram.
5. Gera a sugestão do dia quando agenda, tarefas, reuniões ou observações mudaram.

A IA só devolve JSON; a aplicação valida (Zod) e decide o que salvar.
