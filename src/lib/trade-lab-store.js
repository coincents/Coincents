import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const directory = join(process.cwd(), "tmp");
const statePath = join(directory, "trade-lab.json");
let initialization;

function newState() {
  return { accounts: [], trades: [], adminSessions: {}, challenges: {} };
}

function loadLocal() {
  try {
    return { ...newState(), ...JSON.parse(readFileSync(statePath, "utf8")) };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return newState();
  }
}

async function initialize(prisma) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(31005, 4072)::text AS lock`;
    await tx.$executeRaw`CREATE SCHEMA IF NOT EXISTS coincents_demo`;
    await tx.$executeRaw`
      CREATE TABLE IF NOT EXISTS coincents_demo.ledger (
        id smallint PRIMARY KEY CHECK (id = 1),
        state jsonb NOT NULL
      )
    `;
    await tx.$executeRaw`
      INSERT INTO coincents_demo.ledger (id, state)
      VALUES (1, ${JSON.stringify(newState())}::jsonb)
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

// Mutators are synchronous so the local write is atomic within the dev server.
export async function withLabState(mutate) {
  if (process.env.NODE_ENV !== "production") {
    const state = loadLocal();
    const { changed, result } = mutate(state);
    if (changed) {
      mkdirSync(directory, { recursive: true });
      const tempPath = statePath + ".tmp";
      writeFileSync(tempPath, JSON.stringify(state), { mode: 0o600 });
      renameSync(tempPath, statePath);
    }
    return result;
  }

  const { default: prismaPromise } = await import("./prisma.js");
  const prisma = await prismaPromise;
  initialization ??= initialize(prisma).catch((error) => {
    initialization = undefined;
    throw error;
  });
  await initialization;

  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw`
      SELECT state FROM coincents_demo.ledger WHERE id = 1 FOR UPDATE
    `;
    const state = { ...newState(), ...row.state };
    const { changed, result } = mutate(state);
    if (changed) {
      await tx.$executeRaw`
        UPDATE coincents_demo.ledger SET state = ${JSON.stringify(state)}::jsonb WHERE id = 1
      `;
    }
    return result;
  });
}
