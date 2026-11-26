/**
 * Atualização fora do navegador. Agende no Agendador de Tarefas do Windows
 * (ex.: todo dia às 7h) com:  npm run sync
 */
process.loadEnvFile(".env.local");

async function main() {
  // Import dinâmico: o .env.local precisa estar carregado antes.
  const { prisma } = await import("../src/lib/prisma");
  const { runSync } = await import("../src/services/sync/sync");

  const users = await prisma.user.findMany({
    where: { googleRefreshToken: { not: null }, onboardedAt: { not: null } },
  });

  if (users.length === 0) {
    console.log("Nenhum usuário com cadastro concluído. Entre pela aplicação primeiro.");
    return;
  }

  for (const user of users) {
    const running = await prisma.syncRun.findFirst({ where: { userId: user.id, status: "running" } });
    if (running) {
      console.log(`${user.email}: já existe uma atualização em andamento.`);
      continue;
    }

    const run = await prisma.syncRun.create({ data: { userId: user.id, trigger: "script", status: "running" } });
    console.log(`Atualizando ${user.email}...`);
    await runSync(user.id, run.id);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
