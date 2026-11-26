
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

const OLLAMA_URL = "http://127.0.0.1:11434";

const models = [
  {
    id: "qwen3.5:4b",
    name: "Qwen 3.5 4B",
    description: "Mais leve, ideal para classificação e resumos.",
  },
  {
    id: "qwen3.5:9b",
    name: "Qwen 3.5 9B",
    description: "Mais capacidade para análises complexas.",
  },
];

const rl = createInterface({ input: stdin, output: stdout });

async function checkOllama() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    return response.ok;
  } catch {
    return false;
  }
}

async function listModels() {
  const response = await fetch(`${OLLAMA_URL}/api/tags`);
  const data = await response.json();

  return data.models ?? [];
}

async function installModel(model: string) {
  console.log(`\nInstalando ${model}...\n`);

  await exec("ollama", ["pull", model], {
    windowsHide: true,
  });

  console.log("\nModelo instalado com sucesso!");
}

async function main() {
  console.log("\n===== LOCAL AI MANAGER =====\n");

  if (!(await checkOllama())) {
    console.log("Ollama não está respondendo.");
    console.log("Instale em: https://ollama.com/download");
    return;
  }

  console.log("Ollama conectado!\n");

  while (true) {
    console.log("\n[1] Listar modelos");
    console.log("[2] Instalar modelo");
    console.log("[3] Testar modelo");
    console.log("[0] Sair");

    const option = await rl.question("\nEscolha: ");

    if (option === "0") break;

    if (option === "1") {
      const installed = await listModels();

      console.log("\nModelos instalados:");

      for (const model of installed) {
        console.log(`- ${model.name}`);
      }
    }

    if (option === "2") {
      console.log("\nModelos disponíveis:");

      models.forEach((model, index) => {
        console.log(
          `${index + 1}. ${model.name} - ${model.description}`
        );
      });

      const selected = Number(
        await rl.question("\nEscolha o modelo: ")
      );

      const model = models[selected - 1];

      if (!model) {
        console.log("Opção inválida.");
        continue;
      }

      await installModel(model.id);
    }

    if (option === "3") {
      const installed = await listModels();

      if (installed.length === 0) {
        console.log("Nenhum modelo instalado.");
        continue;
      }

      installed.forEach((model: { name: string }, index: number) => {
        console.log(`${index + 1}. ${model.name}`);
      });

      const selected = Number(
        await rl.question("\nEscolha o modelo: ")
      );

      const model = installed[selected - 1];

      if (!model) continue;

      const response = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: model.name,
          messages: [
            {
              role: "user",
              content: "Responda apenas: modelo funcionando!",
            },
          ],
          stream: false,
        }),
      });

      const result = await response.json();

      console.log("\nResposta:", result.message?.content);
    }
  }
}

main()
  .catch(console.error)
  .finally(() => rl.close());
