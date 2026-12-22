import { address as bitcoinAddress, networks as bitcoinNetworks } from "bitcoinjs-lib";
import { formatUnits, isAddress, parseUnits } from "viem";

const assetDecimals = {
  "Bitcoin:BTC": 8,
  "Ethereum:ETH": 18,
  "Ethereum:USDT": 6,
  "Tron:USDT": 6,
  "Ethereum:USDC": 6,
  "BSC:BNB": 18,
  "Solana:SOL": 9,
};

function whitelist(value) {
  return new Set((value || "").split(",").map((item) => item.trim()).filter(Boolean));
}

export function fundingConfig() {
  if (process.env.NODE_ENV === "production" || process.env.TEST_FUNDS_ENABLED !== "true" ||
      !process.env.TEST_FUNDS_DATABASE_URL) return null;
  const admins = whitelist(process.env.TEST_FUNDS_ADMIN_IDS);
  const wallets = new Set([...whitelist(process.env.TEST_FUNDS_WALLETS)].map((address) => address.toLowerCase()));
  if (!admins.size || !wallets.size || [...wallets].some((address) => !isAddress(address))) return null;

  try {
    const origin = new URL(process.env.TEST_FUNDS_ORIGIN || "http://localhost:3003");
    if (origin.protocol !== "https:" && !(process.env.NODE_ENV === "development" && origin.hostname === "localhost")) return null;
    const routes = JSON.parse(process.env.TEST_FUNDS_ROUTES || "[]");
    const matching = routes.map(({ asset, network, address }) => {
      const id = network + ":" + asset;
      const decimals = assetDecimals[id];
      if (decimals === undefined || !validDestination(network, address)) throw new Error("Invalid route.");
      return { id, asset, network, address, decimals };
    });
    if (!matching.length || new Set(matching.map(({ id }) => id)).size !== matching.length) return null;
    return { admins, wallets, routes: matching, origin: origin.origin };
  } catch {
    return null;
  }
}

export function validDestination(network, address) {
  if (typeof address !== "string") return false;
  if (network === "Ethereum" || network === "BSC") return isAddress(address);
  if (network === "Solana") return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
  try {
    if (network === "Tron") return bitcoinAddress.fromBase58Check(address).version === 0x41;
    if (network === "Bitcoin") return Boolean(bitcoinAddress.toOutputScript(address, bitcoinNetworks.bitcoin));
  } catch {
    return false;
  }
  return false;
}

export function decimalAmount(value, decimals) {
  requireString(value);
  if (!/^\d{1,24}(?:\.\d+)?$/.test(value) || (value.split(".")[1]?.length || 0) > decimals) {
    throw new Error("Enter a positive amount in the asset’s supported precision.");
  }
  const result = parseUnits(value, decimals);
  if (result <= 0n) throw new Error("Enter a positive amount.");
  return result.toString();
}

function requireString(value) {
  if (typeof value !== "string") throw new Error("An amount is required.");
}

export function displayAmount(value, decimals) {
  return formatUnits(BigInt(value), decimals);
}

export function transferReference(network, value) {
  if (typeof value !== "string") throw new Error("Enter a transfer reference.");
  const hash = value.trim();
  const valid = network === "Solana"
    ? /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(hash)
    : ["Bitcoin", "Tron"].includes(network) ? /^[a-f\d]{64}$/i.test(hash) : /^0x[a-f\d]{64}$/i.test(hash);
  if (!valid) throw new Error("Enter a valid transaction hash.");
  // Conservatively allow just one manual credit or payout per transaction.
  return network === "Solana" ? hash : hash.toLowerCase();
}
