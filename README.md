# Jarvis

Assistente pessoal que organiza o seu dia de trabalho e o apresenta em voz alta. Junta a Google Agenda,
as reuniões do Meet (com resumo automático), o Gmail, as suas tarefas, o clima, as cotações e as notícias,
e atende por voz ou por escrito. Roda no seu computador, com um modelo de IA local (Ollama) ou com o Gemini.

Tem uma apresentação do projeto em [`apresentacao/`](apresentacao/) (veja [Apresentação](#apresentação)).

## O que ele faz

- **Hoje:** apresenta o dia em voz alta, numa ordem que muda conforme o dia, projetando o que importa em
  cada parte, e mostra o que fazer agora.
- **Reuniões:** resume as reuniões a partir da transcrição e separa as suas tarefas.
- **E-mails:** lê os não lidos e mostra só os que pedem atenção.
- **Tarefas:** lista com filtros, edição, exclusão e uma proposta para confirmar antes de gravar. Cópia
  opcional no Notion.
- **Conversa:** responde perguntas sobre o seu dia, por texto ou voz.
- **Voz:** fala e escuta neste computador, ou ao vivo com o Gemini.

## Como rodar

1. Node 20.9 ou mais novo. `npm install` (já gera o client do Prisma).
2. Copie `.env.example` para `.env.local` e preencha. Só o Google é obrigatório (veja abaixo); Gemini,
   Notion e clima são opcionais.
3. `npm run db:deploy` cria o banco em `.data/assistente.db`. Rode de novo sempre que o código trouxer
   migrações novas (sem isso, as telas dão erro de coluna).
4. Instale o [Ollama](https://ollama.com) com o modelo de `AI_MODEL` (`npm run models` ajuda). Com a chave
   do Gemini, ele é opcional.
5. `npm run dev` e abra http://localhost:3000. Entre com o Google e preencha o perfil.

**Google (obrigatório).** No Google Cloud, crie uma credencial **Aplicativo da Web** com o redirecionamento
`http://localhost:3000/api/auth/google/callback` e ative as APIs Calendar, Drive e Gmail. Com a tela de
consentimento em modo de teste, o seu e-mail precisa estar em *Usuários de teste*.

**Notion (opcional).** Crie uma integração em https://www.notion.so/profile/integrations, adicione-a à
sua base de tarefas (menu •••, Conexões) e cole o token em *Ajustes*.

**Vozes (opcional).** Instale em *Ajustes, Voz e conversa* ou com `npm run voice:install`. Sem elas, o
Jarvis usa a voz do navegador.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` e `npm start` | versão de produção |
| `npm run lint` | confere o código |
| `npm run db:deploy` | aplica as migrações que faltam no banco |
| `npm run db:migrate` | cria uma migração depois de mudar o `schema.prisma` |
| `npm run db:studio` | abre o banco no Prisma Studio |
| `npm run sync` | atualiza o dia sem abrir o navegador |
| `npm run models` | gerencia os modelos do Ollama |
| `npm run voice:install` | instala uma voz (`-- kokoro`, `-- chatterbox`) ou a escuta (`-- parakeet`) |

## Estrutura

```
src/
  app/          páginas e rotas; o que só uma tela usa fica dentro dela
  components/   interface reaproveitada entre as telas
  context/      estado compartilhado e um contexto por formulário
  hooks/        lógica das telas (voz, conversa, buscas de dados)
  actions/      server actions: o que a tela chama para gravar
  lib/          regras do servidor, banco, sessão e cache
  services/     só requisições HTTP (axios), uma por serviço externo
  browser/      o que só roda no navegador: áudio, microfone, sessão ao vivo
  utils/        funções puras e os schemas Zod (validations/)
  @types/       tipagem das entidades
prisma/         modelo do banco e migrações
scripts/        comandos de terminal e processos das vozes
```

Para gravar, a tela chama uma **action**, que valida com Zod e passa para a **lib**; a lib aplica a regra,
grava no banco e, quando precisa de algo de fora, usa os **services**.

## Tecnologias

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Radix, Prisma com SQLite, Zod, React Hook Form,
TanStack Query e axios. IA com Gemini ou Ollama; vozes locais com Kokoro, Piper e Parakeet.

## Apresentação

Os slides do projeto estão em [`apresentacao/apresentacao-jarvis.pdf`](apresentacao/apresentacao-jarvis.pdf).
Eles contam:

- **Motivação:** nem sempre dava para estar nas reuniões da manhã, e algo importante podia passar.
- **Evolução:** um web scraping que salvava as transcrições do Drive em texto, depois scripts com a API
  do Google mandando tudo por um bot no Discord, até chegar ao Jarvis.
- **Visão geral** do que ele faz, as **pastas** principais e as **tecnologias**.
- **Uso de IA:** como reaproveitamos as versões anteriores e projetos com boa arquitetura, guiando a IA
  pelos nossos padrões para construir as funcionalidades.
- **Demonstração.**

Equipe: Lucas Maia, Felipe Reges e Andrey Henrique.
