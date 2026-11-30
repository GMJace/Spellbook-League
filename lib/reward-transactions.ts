import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const shared = globalThis as typeof globalThis & { spellbookRewardQueue?: Promise<void> };

export async function withRewardTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  // SQLite has one writer. Queue interactive reward transactions in this process
  // so simultaneous claims cannot hold competing connections while awaiting it.
  // Database predicates still protect codes when requests come from other processes.
  const previous = shared.spellbookRewardQueue ?? Promise.resolve();
  let release!: () => void;
  shared.spellbookRewardQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await prisma.$transaction(work);
  } finally {
    release();
  }
}
