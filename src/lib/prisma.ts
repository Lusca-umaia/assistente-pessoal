import "server-only";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

function createClient() {
  return new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: env.databaseUrl }),
  });
}

/**
 * Reaproveita a conexão entre recarregamentos do `next dev`. Se o client foi
 * gerado de novo (mudança no schema), a classe muda e uma conexão nova é criada,
 * sem precisar reiniciar o servidor.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaClass?: typeof PrismaClient };

const reusable = globalForPrisma.prismaClass === PrismaClient ? globalForPrisma.prisma : undefined;
export const prisma = reusable ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaClass = PrismaClient;
}
