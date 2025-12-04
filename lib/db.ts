import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

let prismaInstance: PrismaClient;

try {
  prismaInstance =
    globalForPrisma.prisma ||
    new PrismaClient({
      log: ['query'],
    });
} catch (e) {
  console.warn("Failed to initialize Prisma Client. Using Mock DB.");
  // Create a proxy to mock Prisma calls
  prismaInstance = new Proxy({} as PrismaClient, {
    get: (target, prop) => {
      if (prop === 'transaction') {
        return {
          create: async () => ({ id: 'mock-id', type: 'SALE', amount: 0, items: [], createdAt: new Date() }),
          findMany: async () => [],
        };
      }
      return undefined;
    },
  });
}

export const prisma = prismaInstance;

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
