import { NextResponse } from "next/server";
import {
  createAccount,
  createAdminSession,
  endAdminSession,
  isAdminSession,
  placeTrade,
  setDemoBalance,
  snapshot,
  walletAccount,
} from "@/lib/trade-lab";
import { requestWalletChallenge, verifyWalletChallenge } from "@/lib/trade-lab-wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USER_COOKIE = "coin_trade_lab_user";
const ADMIN_COOKIE = "coin_trade_lab_admin";
const WALLET_COOKIE = "coin_trade_lab_wallet";
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const cookie = { httpOnly: true, sameSite: "strict", path: "/api/trade-lab" };

function reply(data, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function localRequest(request) {
  if (process.env.NODE_ENV !== "development") return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    const local = new URL("http://" + host);
    return local.host === host && loopback.has(local.hostname);
  } catch {
    return false;
  }
}

export function GET(request) {
  if (!localRequest(request)) return reply({ error: "Not found." }, 404);
  const view = request.nextUrl.searchParams.get("view");
  if (view === "admin") {
    if (!isAdminSession(request.cookies.get(ADMIN_COOKIE)?.value)) {
      return reply({ error: "Sign in to view the demo admin." }, 401);
    }
    return reply(snapshot(undefined, true));
  }
  if (view === "wallet") return reply(snapshot(request.cookies.get(WALLET_COOKIE)?.value));
  return reply(snapshot(request.cookies.get(USER_COOKIE)?.value));
}

export async function POST(request) {
  if (!localRequest(request)) return reply({ error: "Not found." }, 404);
  const origin = request.headers.get("origin");
  if (origin !== "http://" + request.headers.get("host")) {
    return reply({ error: "Invalid origin." }, 403);
  }

  const body = await request.json().catch(() => null);
  if (!body) return reply({ error: "Invalid request." }, 400);

  const user = request.cookies.get(USER_COOKIE)?.value;
  const admin = request.cookies.get(ADMIN_COOKIE)?.value;
  const wallet = request.cookies.get(WALLET_COOKIE)?.value;

  switch (body.action) {
    case "walletChallenge": {
      const challenge = requestWalletChallenge(body.address, body.chainId, origin);
      return challenge ? reply(challenge) : reply({ error: "Invalid wallet or chain." }, 400);
    }
    case "walletVerify": {
      const address = await verifyWalletChallenge(body.id, body.signature);
      if (!address) return reply({ error: "Wallet verification failed. Try again." }, 401);
      const session = walletAccount(address);
      const response = reply(snapshot(session));
      response.cookies.set(WALLET_COOKIE, session, { ...cookie, maxAge: 30 * 86_400 });
      return response;
    }
    case "walletTrade": {
      if (!wallet || typeof body.walletAddress !== "string" || !body.walletAddress) {
        return reply({ error: "Sign in with your wallet first." }, 401);
      }
      const error = placeTrade(wallet, body);
      return error ? reply({ error }, 400) : reply(snapshot(wallet));
    }
    case "setBalance": {
      if (!isAdminSession(admin)) return reply({ error: "Sign in." }, 401);
      const error = setDemoBalance(admin, body.accountId, body.balance);
      return error ? reply({ error }, 400) : reply(snapshot(undefined, true));
    }
    case "login": {
      if (body.username !== "admin" || body.password !== "admin") {
        return reply({ error: "Incorrect demo credentials." }, 401);
      }
      endAdminSession(admin);
      const response = reply(snapshot(undefined, true));
      response.cookies.set(ADMIN_COOKIE, createAdminSession(), { ...cookie, maxAge: 28_800 });
      return response;
    }
    case "logout": {
      endAdminSession(admin);
      const response = reply({ ok: true });
      response.cookies.set(ADMIN_COOKIE, "", { ...cookie, maxAge: 0 });
      return response;
    }
    case "start": {
      const current = snapshot(user);
      if (current.account) return reply(current);
      const session = createAccount();
      const response = reply(snapshot(session));
      response.cookies.set(USER_COOKIE, session, { ...cookie, maxAge: 30 * 86_400 });
      return response;
    }
    case "trade": {
      if (!user) return reply({ error: "Start a demo account first." }, 401);
      const error = placeTrade(user, body);
      return error ? reply({ error }, 400) : reply(snapshot(user));
    }
    default:
      return reply({ error: "Unknown action." }, 400);
  }
}
