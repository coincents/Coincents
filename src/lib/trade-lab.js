import { randomUUID } from "node:crypto";
import { withLabState } from "./trade-lab-store.js";

export const DEMO_ADMIN_COOKIE = "coin_trade_lab_ops";

const DURATIONS = new Set([10, 30, 60]);
const STARTING_CREDITS = 0;
const RETURN_PERCENT = 20;
const DEMO_ASSETS = { BTC: 6_500_000, ETH: 200_000, SOL: 15_000 };

const runtime = globalThis.coincentsTradeLab ??= {
  timer: null,
};

export function demoPrice(timestamp, asset = "ETH") {
  const base = DEMO_ASSETS[asset];
  const tick = Math.floor(timestamp / 1000) + (asset === "ETH" ? 0 : base % 97);
  return Math.round(base + base * .007 * Math.sin(tick / 7) + base * .003 * Math.sin(tick / 2.3));
}

function scheduleSettlement(trades) {
  clearTimeout(runtime.timer);
  const due = trades.reduce((next, trade) => (
    trade.status === "OPEN" ? Math.min(next, trade.expiresAt) : next
  ), Infinity);
  if (!Number.isFinite(due)) return;

  runtime.timer = setTimeout(() => {
    updateState().catch((error) => console.error("Could not settle trade lab positions", error));
  }, Math.max(1, due - Date.now()));
  runtime.timer.unref();
}

async function updateState(change) {
  const state = await withLabState((state) => {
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
    return { changed, result: state };
  });
  if (process.env.NODE_ENV !== "production") scheduleSettlement(state.trades);
  return state;
}

export async function snapshot(session, admin = false) {
  const state = await updateState();
  const account = state.accounts.find(({ sessionId }) => sessionId === session);
  const trades = admin ? state.trades : state.trades.filter(({ accountId }) => accountId === account?.id);
  return {
    price: demoPrice(Date.now()),
    now: Date.now(),
    prices: Object.fromEntries(Object.keys(DEMO_ASSETS).map((asset) => [asset, demoPrice(Date.now(), asset)])),
    account: account ? { id: account.id, name: account.name, balance: account.balance, walletAddress: account.walletAddress } : null,
    accounts: admin ? state.accounts.map(({ id, name, balance, walletAddress, createdAt }) => ({
      id, name, balance, createdAt,
      walletLabel: walletAddress ? `${walletAddress.slice(0, 8)}…${walletAddress.slice(-4)}` : null,
    })) : [],
    trades: trades.slice().reverse(),
  };
}

export async function createAccount() {
  const session = randomUUID();
  await updateState((state) => {
    state.accounts.push({ id: randomUUID(), sessionId: session, balance: STARTING_CREDITS });
    return true;
  });
  return session;
}

export async function walletAccount(address) {
  let session;
  await updateState((state, now) => {
    const account = state.accounts.find(({ walletAddress }) => walletAddress === address);
    if (account) {
      session = account.sessionId;
      return false;
    }
    if (state.accounts.length >= 1000) return false;
    session = randomUUID();
    state.accounts.push({ id: randomUUID(), sessionId: session, walletAddress: address, balance: STARTING_CREDITS, createdAt: now });
    return true;
  });
  return session;
}

export async function setDemoName(session, name) {
  if (typeof name !== "string") return "Enter a display name.";
  const value = name.trim();
  if (!value || value.length > 48 || /[\p{Cc}\p{Cf}]/u.test(value)) {
    return "Enter a display name of 1–48 characters.";
  }
  let error;
  await updateState((state) => {
    const account = state.accounts.find(({ sessionId }) => sessionId === session);
    if (!session || !account) {
      error = "Sign in first.";
      return false;
    }
    if (account.name === value) return false;
    account.name = value;
    return true;
  });
  return error;
}

export async function setDemoBalance(adminSession, accountId, balance) {
  if (!(await isAdminSession(adminSession))) return "Sign in.";
  if (!Number.isSafeInteger(balance) || balance < 0 || balance > 100_000_000) {
    return "Enter a valid balance between 0 and 1,000,000 demo credits.";
  }
  let error;
  await updateState((state) => {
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

export async function placeTrade(session, { direction, stake, duration, asset = "ETH", walletAddress }) {
  if (!["UP", "DOWN"].includes(direction) || !DURATIONS.has(duration) ||
      !Object.hasOwn(DEMO_ASSETS, asset) ||
      !Number.isSafeInteger(stake) || stake < 500 || stake > 100_000 || stake % 100 !== 0) {
    return "Choose a direction, a whole-credit stake of 5–1,000, and an available duration.";
  }

  let error;
  await updateState((state, now) => {
    const account = state.accounts.find(({ sessionId }) => sessionId === session);
    if (walletAddress && account?.walletAddress !== walletAddress) {
      error = "Sign in with this wallet before placing a trade.";
      return false;
    }
    if (!account || account.balance < stake) {
      error = "Your demo account has insufficient credits.";
      return false;
    }
    if (!account.name) {
      error = "Enter a display name before placing a trade.";
      return false;
    }
    if (state.trades.length >= 10_000) {
      error = "The demo has reached its trade limit.";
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

export async function createAdminSession(previousSession) {
  const session = randomUUID();
  return withLabState((state) => {
    const now = Date.now();
    for (const [key, expires] of Object.entries(state.adminSessions)) {
      if (expires <= now || key === previousSession) delete state.adminSessions[key];
    }
    if (Object.keys(state.adminSessions).length >= 1000) return { changed: true, result: null };
    state.adminSessions[session] = now + 8 * 60 * 60 * 1000;
    return { changed: true, result: session };
  });
}

export async function isAdminSession(session) {
  if (!session) return false;
  return withLabState((state) => ({
    changed: false,
    result: Object.hasOwn(state.adminSessions, session) && state.adminSessions[session] > Date.now(),
  }));
}

export async function endAdminSession(session) {
  if (!session) return;
  return withLabState((state) => ({
    changed: Object.hasOwn(state.adminSessions, session) && delete state.adminSessions[session],
  }));
}
