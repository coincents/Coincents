import { randomBytes, randomUUID } from "node:crypto";
import { SiweMessage } from "siwe";
import { getAddress, isAddress, verifyMessage } from "viem";

const challenges = globalThis.coincentsTradeLabChallenges ??= new Map();
const TIMEOUT_MS = 5 * 60 * 1000;

export function requestWalletChallenge(address, chainId, origin) {
  if (typeof address !== "string" || !isAddress(address) ||
      !Number.isSafeInteger(chainId) || chainId < 1) return null;

  const now = Date.now();
  for (const [id, challenge] of challenges) {
    if (challenge.expires <= now) challenges.delete(id);
  }
  if (challenges.size >= 1000) return null;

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

  challenges.set(id, { address: getAddress(address), message, expires });
  return { id, message };
}

export async function verifyWalletChallenge(id, signature) {
  const challenge = challenges.get(id);
  challenges.delete(id);
  if (!challenge || challenge.expires <= Date.now() || typeof signature !== "string") return null;
  try {
    const valid = await verifyMessage({ address: challenge.address, message: challenge.message, signature });
    return valid ? challenge.address.toLowerCase() : null;
  } catch {
    return null;
  }
}
