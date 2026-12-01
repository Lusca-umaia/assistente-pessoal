/**
 * Instala uma voz deste computador, ou o reconhecimento de fala.
 *   npm run voice:install            → Piper + voz padrão (pt_BR-faber-medium)
 *   npm run voice:install -- <voz>   → outra voz do catálogo, ex.: pt_BR-cadu-medium
 *   npm run voice:install -- kokoro    → vozes do Kokoro (500 MB)
 *   npm run voice:install -- parakeet  → reconhecimento de fala (700 MB)
 *   npm run voice:install -- chatterbox → voz avançada (1,6 GB)
 * Também dá para baixar e escolher vozes em Ajustes.
 */
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  // Import dinâmico: o .env.local precisa estar carregado antes.
  const { env } = await import("../src/lib/env");
  const { installVoice } = await import("../src/services/voice/install");
  const voice = process.argv[2] || env.voice.model;

  console.log(`Instalando ${voice}...`);
  let shown = -1;
  await installVoice(voice, (ratio) => {
    const pct = Math.floor(ratio * 10) * 10;
    if (pct === shown) return;
    shown = pct;
    console.log(`  ${pct}%`);
  });
  console.log(`Pronto: "${voice}" em ${env.voice.dir}. Escolha em Ajustes, Voz e conversa.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
