import { PrismaClient } from "@prisma/client";
import { newFundingLedger } from "./ledger";
import { fundingConfig } from "./config";

let databaseUrl;
let prisma;
let initialized;

async function initialize(client) {
  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(31005, 4073)::text AS lock`;
    await tx.$executeRaw`CREATE SCHEMA IF NOT EXISTS coincents_funding_pilot`;
    await tx.$executeRaw`
      CREATE TABLE IF NOT EXISTS coincents_funding_pilot.ledger (
        id smallint PRIMARY KEY CHECK (id = 1),
        state jsonb NOT NULL
      )
    `;
    await tx.$executeRaw`
      INSERT INTO coincents_funding_pilot.ledger (id, state)
      VALUES (1, ${JSON.stringify({ ...newFundingLedger(), sessions: {} })}::jsonb)
      ON CONFLICT (id) DO NOTHING
    `;
  });
}

export async function withFundingLedger(operation, write = false) {
  const url = process.env.TEST_FUNDS_DATABASE_URL;
  if (!fundingConfig()) throw new Error("Test funding is disabled.");
  const pilot = new URL(url);
  const live = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  if (live && pilot.hostname.toLowerCase() === live.hostname.toLowerCase() &&
      (pilot.port || "5432") === (live.port || "5432") &&
      decodeURIComponent(pilot.pathname) === decodeURIComponent(live.pathname)) {
    throw new Error("Configure a dedicated pilot database.");
  }
  if (databaseUrl !== url) {
    databaseUrl = url;
    prisma = new PrismaClient({ datasources: { db: { url } } });
    initialized = undefined;
  }
  initialized ??= initialize(prisma).catch((error) => {
    initialized = undefined;
    throw error;
  });
  await initialized;

  return prisma.$transaction(async (tx) => {
    const [row] = write
      ? await tx.$queryRaw`SELECT state FROM coincents_funding_pilot.ledger WHERE id = 1 FOR UPDATE`
      : await tx.$queryRaw`SELECT state FROM coincents_funding_pilot.ledger WHERE id = 1`;
    const result = operation(row.state);
    if (write) {
      await tx.$executeRaw`
        UPDATE coincents_funding_pilot.ledger SET state = ${JSON.stringify(row.state)}::jsonb WHERE id = 1
      `;
    }
    return result;
  });
}
