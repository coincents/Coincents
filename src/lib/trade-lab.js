import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const directory = join(process.cwd(), "tmp");
const statePath = join(directory, "trade-lab.json");
const DURATIONS = new Set([10, 30, 60]);
const STARTING_CREDITS = 100_000;
const RETURN_PERCENT = 20;
const DEMO_ASSETS = { BTC: 6_500_000, ETH: 200_000, SOL: 15_000 };

const runtime = globalThis.coincentsTradeLab ??= {
  timer: null,
  adminSessions: new Map(),
};

export function demoPrice(timestamp, asset = "ETH") {
  const base = DEMO_ASSETS[asset];
  const tick = Math.floor(timestamp / 1000) + (asset === "ETH" ? 0 : base % 97);
  return Math.round(base + base * .007 * Math.sin(tick / 7) + base * .003 * Math.sin(tick / 2.3));
}

function readState() {
  try {
    return JSON.parse(readFileSync(statePath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { accounts: [], trades: [] };
  }
}

function saveState(state) {
  mkdirSync(directory, { recursive: true });
  const tempPath = join(directory, "trade-lab.json.tmp");
  writeFileSync(tempPath, JSON.stringify(state), { mode: 0o600 });
  renameSync(tempPath, statePath);
}

function scheduleSettlement(trades) {
  clearTimeout(runtime.timer);
  const due = trades.reduce((next, trade) => (
    trade.status === "OPEN" ? Math.min(next, trade.expiresAt) : next
  ), Infinity);
  if (!Number.isFinite(due)) return;

  runtime.timer = setTimeout(() => {
    try {
      updateState();
    } catch (error) {
      console.error("Could not settle trade lab positions", error);
    }
  }, Math.max(1, due - Date.now()));
  runtime.timer.unref();
}

function updateState(change) {
  const state = readState();
  const now = Date.now();
  let changed = false;

  for (const trade of state.trades) {
    if (trade.status !== "OPEN" || trade.expiresAt > now) continue;
    const closePrice = demoPrice(trade.expiresAt, trade.asset);
    const difference = closePrice - trade.openPrice;
    const won = trade.direction === "UP" ? difference > 0 : difference < 0;
    const pnl = difference === 0 ? 0 : won ? trade.stake * RETURN_PERCENT / 100 : -trade.stake;
    const account = state.accounts.find(({ id }) => id === trade.accountId);
    account.balance += trade.stake + pnl;
    Object.assign(trade, {
      closePrice,
      pnl,
      settledAt: now,
      status: difference === 0 ? "DRAW" : won ? "WON" : "LOST",
    });
    changed = true;
  }

  if (change) changed = change(state, now) || changed;
  if (changed) saveState(state);
  scheduleSettlement(state.trades);
  return state;
}

export function snapshot(session, admin = false) {
  const state = updateState();
  const account = state.accounts.find(({ sessionId }) => sessionId === session);
  const trades = admin ? state.trades : state.trades.filter(({ accountId }) => accountId === account?.id);
  return {
    price: demoPrice(Date.now()),
    now: Date.now(),
    prices: Object.fromEntries(Object.keys(DEMO_ASSETS).map((asset) => [asset, demoPrice(Date.now(), asset)])),
    account: account ? { id: account.id, balance: account.balance, walletAddress: account.walletAddress } : null,
    accounts: admin ? state.accounts.map(({ id, balance, walletAddress, createdAt }) => ({ id, balance, walletAddress, createdAt })) : [],
    trades: trades.slice(-100).reverse(),
  };
}

export function createAccount() {
  const session = randomUUID();
  updateState((state) => {
    state.accounts.push({ id: randomUUID(), sessionId: session, balance: STARTING_CREDITS });
    return true;
  });
  return session;
}

export function walletAccount(address) {
  let session;
  updateState((state, now) => {
    const account = state.accounts.find(({ walletAddress }) => walletAddress === address);
    if (account) {
      session = account.sessionId;
      return false;
    }
    session = randomUUID();
    state.accounts.push({ id: randomUUID(), sessionId: session, walletAddress: address, balance: STARTING_CREDITS, createdAt: now });
    return true;
  });
  return session;
}

export function setDemoBalance(adminSession, accountId, balance) {
  if (!isAdminSession(adminSession)) return "Sign in.";
  if (!Number.isSafeInteger(balance) || balance < 0 || balance > 100_000_000) {
    return "Enter a valid balance between 0 and 1,000,000 demo credits.";
  }
  let error;
  updateState((state) => {
    const account = state.accounts.find(({ id }) => id === accountId);
    if (!account) {
      error = "Account not found.";
      return false;
    }
    account.balance = balance;
    return true;
  });
  return error;
}

export function placeTrade(session, { direction, stake, duration, asset = "ETH", walletAddress }) {
  if (!["UP", "DOWN"].includes(direction) || !DURATIONS.has(duration) ||
      !Object.hasOwn(DEMO_ASSETS, asset) ||
      !Number.isSafeInteger(stake) || stake < 500 || stake > 100_000 || stake % 100 !== 0) {
    return "Choose a direction, a whole-credit stake of 5–1,000, and an available duration.";
  }

  let error;
  updateState((state, now) => {
    const account = state.accounts.find(({ sessionId }) => sessionId === session);
    if (walletAddress && account?.walletAddress !== walletAddress) {
      error = "Sign in with this wallet before placing a trade.";
      return false;
    }
    if (!account || account.balance < stake) {
      error = "Your demo account has insufficient credits.";
      return false;
    }
    account.balance -= stake;
    state.trades.push({
      id: randomUUID(),
      accountId: account.id,
      direction,
      asset,
      stake,
      openPrice: demoPrice(now, asset),
      openedAt: now,
      expiresAt: now + duration * 1000,
      status: "OPEN",
    });
    return true;
  });
  return error;
}

export function createAdminSession() {
  for (const [session, expiry] of runtime.adminSessions) {
    if (expiry <= Date.now()) runtime.adminSessions.delete(session);
  }
  const session = randomUUID();
  runtime.adminSessions.set(session, Date.now() + 8 * 60 * 60 * 1000);
  return session;
}

export function isAdminSession(session) {
  return (runtime.adminSessions.get(session) ?? 0) > Date.now();
}

export function endAdminSession(session) {
  runtime.adminSessions.delete(session);
}
