import { randomUUID } from "node:crypto";
import { fundingConfig } from "./config";
import { withFundingLedger } from "./store";

export const FUNDING_SESSION_COOKIE = "coin_test_funding";

export async function issueFundingSession(account) {
  const config = fundingConfig();
  if (!account?.walletAddress || !config?.wallets.has(account.walletAddress)) return null;
  const session = randomUUID();
  await withFundingLedger((state) => {
    const now = Date.now();
    for (const [key, value] of Object.entries(state.sessions)) {
      if (value.expires <= now) delete state.sessions[key];
    }
    state.sessions[session] = { id: account.id, walletAddress: account.walletAddress, expires: now + 30 * 60 * 1000 };
  }, true);
  return session;
}

export function fundingAccount(state, session, config) {
  if (!session || !Object.hasOwn(state.sessions, session)) return null;
  const account = state.sessions[session];
  if (account.expires <= Date.now() || !config.wallets.has(account.walletAddress)) return null;
  return account.id;
}
