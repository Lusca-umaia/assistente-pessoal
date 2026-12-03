# Requisições por funcionalidade

O caminho de cada funcionalidade: onde entra no servidor, que APIs chama e se usa prompt. "LLM" é o
modelo escolhido em *Ajustes, Inteligência* (Gemini ou Ollama); o resto é regra. Quase tudo também lê e
grava no SQLite.

![Funcionalidades do Jarvis: o caminho de cada requisição, as APIs e os prompts](funcionalidades.svg)

O mesmo, em faixas Mermaid:

```mermaid
flowchart TB
  subgraph L1["Abrir o dia"]
    direction LR
    a1["página /"] --> a2["loadDashboard"] --> a3[("SQLite, Google Agenda,<br/>Open-Meteo, AwesomeAPI, RSS")]
  end
  subgraph L2["Apresentação"]
    direction LR
    b1["/api/jarvis/script"] --> b2["dados do dia"] --> b3{{"LLM: destaques e<br/>resumo das notícias"}} --> b3b["frase estoica:<br/>stoic-quotes.com"] --> b4["conferência por regra<br/>e conectivos"] --> b5["voz"]
  end
  subgraph L3["Pergunta no chat"]
    direction LR
    c1["/api/jarvis/chat"] --> c2{{"LLM: de onde<br/>vem a resposta"}} --> c3[("dia, Google Notícias,<br/>Wikipédia, matéria, Gmail")] --> c4{{"LLM: resposta"}} --> c5["texto e voz"]
  end
  subgraph L4["Comando"]
    direction LR
    d1["regra no navegador"] --> d2["server action"] --> d3[("SQLite")] -.-> d4[("Notion, se conectado")]
  end
  subgraph L5["Tarefa nova"]
    direction LR
    e1["regra: rascunho"] --> e2["draftTaskAction"] --> e3{{"LLM: título, área, datas,<br/>prioridade, esforço, duração"}} --> e4["ficha, confirmação"] --> e5["applyProposalAction"] --> e6[("SQLite")] -.-> e7[("Notion, se conectado")]
  end
  subgraph L6["Organizar a semana, fechar o dia"]
    direction LR
    f1["regra: arrange, closing"] --> f2["proposta, confirmação"] --> f3["applyProposalAction<br/>closeDayAction"] --> f4[("SQLite")] -.-> f5[("Notion, se conectado")]
  end
  subgraph L7["E-mails úteis"]
    direction LR
    g1["/api/jarvis/emails"] --> g2[("Gmail")] --> g3{{"LLM: triagem e resumo"}}
  end
  subgraph L8["Reuniões"]
    direction LR
    h1["startSyncAction<br/>npm run sync"] --> h2[("Google Agenda,<br/>Google Drive")] --> h3{{"LLM: análise<br/>da transcrição"}} --> h4[("SQLite")]
  end
  subgraph L9["Conversa ao vivo"]
    direction LR
    i1["/api/live"] --> i2[("Gemini auth_tokens")] --> i3{{"Gemini Live:<br/>instruções do dia"}} --> i4["consultar_central"] --> i5["/api/jarvis/chat"]
  end
  subgraph L10["Voz"]
    direction LR
    j1["/api/tts"] --> j2["Kokoro, Chatterbox, Piper<br/>(local)"]
  end
  subgraph L11["Escuta"]
    direction LR
    k1["/api/stt"] --> k2["Parakeet (local)"]
  end
  subgraph L12["Áreas"]
    direction LR
    l1["actions/areas"] --> l2[("SQLite")] -.-> l3[("Notion, se conectado")]
  end
  subgraph L13["Entrar"]
    direction LR
    m1["/api/auth/google"] --> m2[("Google OAuth")]
  end

  L1 ~~~ L2 ~~~ L3 ~~~ L4 ~~~ L5 ~~~ L6 ~~~ L7 ~~~ L8 ~~~ L9 ~~~ L10 ~~~ L11 ~~~ L12 ~~~ L13

  classDef prompt fill:#3a2a14,stroke:#ffb84d,color:#fff3e0
  classDef api fill:#1d2a22,stroke:#6fd08c,color:#e8eef1
  class b3,c2,c4,e3,g3,h3,i3 prompt
  class a3,c3,d3,e6,f4,g2,h2,h4,i2,l2,m2 api
```

Em laranja, os passos com prompt; em verde, as APIs e o banco.

| Funcionalidade | Entra por | APIs | Prompt |
| --- | --- | --- | --- |
| Abrir o dia | página `/` | SQLite, Agenda, Open-Meteo, AwesomeAPI, RSS (e a troca com o Notion, se conectado) | não |
| Apresentação | `/api/jarvis/script` | LLM | sim: destaques do dia e resumo das notícias |
| Pergunta no chat | `/api/jarvis/chat` | LLM, Google Notícias, Wikipédia, site da matéria, Gmail, resumos de reuniões (SQLite) | sim: classificar e responder |
| Comando | regra no navegador, server actions | SQLite; Notion depois, se conectado | não |
| Tarefa nova | ficha (à mão) ou `draftTaskAction`, depois `applyProposalAction` | LLM (só pela conversa), SQLite; Notion depois, se conectado | pela conversa: título, área, datas, prioridade, esforço e duração |
| Organizar a semana, fechar o dia | regra, `applyProposalAction`, `closeDayAction` | SQLite; Notion depois, se conectado | não |
| E-mails úteis | `/api/jarvis/emails` | Gmail, LLM | sim: triagem e resumo |
| Reuniões | `startSyncAction` ou `npm run sync` | Agenda, Drive, LLM | sim: análise da transcrição |
| Conversa ao vivo | `/api/live`, depois WebSocket | Gemini Live, e a central pelo chat | sim: instruções do dia |
| Voz | `/api/tts` (ou Gemini Live) | processos locais | não |
| Escuta | `/api/stt` | Parakeet, local | não |
| Áreas | `actions/areas` | SQLite; Notion junto, se conectado | não |
| Entrar | `/api/auth/google` | Google OAuth | não |
