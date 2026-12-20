import { randomBytes, randomUUID } from "node:crypto";
import { SiweMessage } from "siwe";
import { getAddress, isAddress, verifyMessage } from "viem";

import { withLabState } from "./trade-lab-store.js";
const TIMEOUT_MS = 5 * 60 * 1000;

export async function requestWalletChallenge(address, chainId, origin) {
  if (typeof address !== "string" || !isAddress(address) ||
      !Number.isSafeInteger(chainId) || chainId < 1) return null;

  const now = Date.now();
  const id = randomUUID();
  const expires = now + TIMEOUT_MS;
  const message = new SiweMessage({
    domain: new URL(origin).host,
    address: getAddress(address),
    statement: "Sign in to the Coincents demo using your wallet.",
    uri: new URL("/test-dashboard/", origin).href,
    version: "1",
    chainId,
    nonce: randomBytes(16).toString("hex"),
    issuedAt: new Date(now).toISOString(),
    expirationTime: new Date(expires).toISOString(),
  }).prepareMessage();

  return withLabState((state) => {
    for (const [key, challenge] of Object.entries(state.challenges)) {
      if (challenge.expires <= now) delete state.challenges[key];
    }
    if (Object.keys(state.challenges).length >= 1000) return { changed: true, result: null };
    state.challenges[id] = { address: getAddress(address), message, expires };
    return { changed: true, result: { id, message } };
  });
}

export async function verifyWalletChallenge(id, signature) {
  if (typeof id !== "string" || typeof signature !== "string") return null;
  const challenge = await withLabState((state) => {
    if (!Object.hasOwn(state.challenges, id)) return { changed: false, result: null };
    const result = state.challenges[id];
    delete state.challenges[id];
    return { changed: true, result };
  });
  if (!challenge || challenge.expires <= Date.now()) return null;
  try {
    const valid = await verifyMessage({ address: challenge.address, message: challenge.message, signature });
    return valid ? challenge.address.toLowerCase() : null;
  } catch {
    return null;
  }
}
