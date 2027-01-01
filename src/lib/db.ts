import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

function hasAiReplyDelegates(client: PrismaClient | undefined): boolean {
  if (!client) return false;
  const delegates = client as unknown as Record<string, unknown>;
  return (
    typeof delegates.aiReplySettings === "object" &&
    delegates.aiReplySettings !== null &&
    typeof delegates.aiReplyRule === "object" &&
    delegates.aiReplyRule !== null &&
    typeof delegates.aiReplyExample === "object" &&
    delegates.aiReplyExample !== null &&
    typeof delegates.aiReplyEvent === "object" &&
    delegates.aiReplyEvent !== null &&
    typeof delegates.aiReplyChannelConfig === "object" &&
    delegates.aiReplyChannelConfig !== null &&
    typeof delegates.whatsAppLinkSession === "object" &&
    delegates.whatsAppLinkSession !== null
  );
}

function resolvePrismaClient(): PrismaClient {
  const cached = globalForPrisma.prisma;
  if (
    process.env.NODE_ENV !== "production" &&
    cached &&
    !hasAiReplyDelegates(cached)
  ) {
    void cached.$disconnect().catch(() => undefined);
    globalForPrisma.prisma = undefined;
  }

  const client = globalForPrisma.prisma ?? createClient();
  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client;
  }
  return client;
}

export const prisma = resolvePrismaClient();

export function isAiReplySchemaReady(): boolean {
  return hasAiReplyDelegates(prisma);
}
