import { NextResponse } from "next/server";
import { fundingConfig } from "@/lib/test-funding/config";
import { FUNDING_SESSION_COOKIE, issueFundingSession } from "@/lib/test-funding/session";
import {
  DEMO_ADMIN_COOKIE,
  createAccount,
  createAdminSession,
  endAdminSession,
  isAdminSession,
  placeTrade,
  setDemoBalance,
  setDemoName,
  snapshot,
  walletAccount,
} from "@/lib/trade-lab";
import { requestWalletChallenge, verifyWalletChallenge } from "@/lib/trade-lab-wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USER_COOKIE = "coin_trade_lab_user";
const WALLET_COOKIE = "coin_trade_lab_wallet";
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const cookie = { httpOnly: true, sameSite: "strict", path: "/api/trade-lab" };

function reply(data, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function allowedOrigin(request) {
  const host = request.headers.get("host");
  if (!host) return null;
  if (process.env.NODE_ENV === "production") {
    const configuredOrigin = process.env.TRADE_LAB_ORIGIN || "https://www.coincents.org";
    try {
      const url = new URL(configuredOrigin);
      return url.host === host ? url.origin : null;
    } catch {
      return null;
    }
  }
  if (process.env.NODE_ENV !== "development") return null;
  try {
    const local = new URL("http://" + host);
    return local.host === host && loopback.has(local.hostname) ? local.origin : null;
  } catch {
    return null;
  }
}

export async function GET(request) {
  if (!allowedOrigin(request)) return reply({ error: "Not found." }, 404);
  const view = request.nextUrl.searchParams.get("view");
  if (view === "admin") {
    if (!(await isAdminSession(request.cookies.get(DEMO_ADMIN_COOKIE)?.value))) {
      return reply({ error: "Sign in to view the demo admin." }, 401);
    }
    return reply(await snapshot(undefined, true));
  }
  if (view === "wallet") {
    const data = await snapshot(request.cookies.get(WALLET_COOKIE)?.value);
    const pilot = fundingConfig();
    if (pilot?.wallets.has(data.account?.walletAddress)) {
      data.funding = request.cookies.has(FUNDING_SESSION_COOKIE) ? "signed-in" : "sign-in";
    }
    return reply(data);
  }
  return reply(await snapshot(request.cookies.get(USER_COOKIE)?.value));
}

export async function POST(request) {
  const origin = allowedOrigin(request);
  if (!origin) return reply({ error: "Not found." }, 404);
  if (request.headers.get("origin") !== origin) {
    return reply({ error: "Invalid origin." }, 403);
  }

  const sessionCookie = { ...cookie, secure: origin.startsWith("https:") };
  const adminCookie = { ...sessionCookie, path: "/" };
  const nativeForm = request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const body = nativeForm
    ? await request.formData().then(Object.fromEntries).catch(() => null)
    : await request.json().catch(() => null);
  if (!body) return reply({ error: "Invalid request." }, 400);
  if (nativeForm && !["login", "logout", "setBalance"].includes(body.action)) {
    return reply({ error: "Invalid request." }, 400);
  }
  const adminRedirect = (error) => {
    const url = new URL("/test-admin/", origin);
    if (error) url.searchParams.set("error", error);
    return NextResponse.redirect(url, 303);
  };

  const user = request.cookies.get(USER_COOKIE)?.value;
  const admin = request.cookies.get(DEMO_ADMIN_COOKIE)?.value;
  const wallet = request.cookies.get(WALLET_COOKIE)?.value;

  switch (body.action) {
    case "setName": {
      const session = body.view === "wallet" ? wallet : user;
      if (!session) return reply({ error: "Sign in first." }, 401);
      const error = await setDemoName(session, body.name);
      return error ? reply({ error }, 400) : reply(await snapshot(session));
    }
    case "walletChallenge": {
      const challenge = await requestWalletChallenge(body.address, body.chainId, origin);
      return challenge ? reply(challenge) : reply({ error: "Invalid wallet or chain." }, 400);
    }
    case "walletVerify": {
      const address = await verifyWalletChallenge(body.id, body.signature);
      if (!address) return reply({ error: "Wallet verification failed. Try again." }, 401);
      const session = await walletAccount(address);
      if (!session) return reply({ error: "The demo has reached its account limit." }, 503);
      const data = await snapshot(session);
      const pilot = fundingConfig();
      let pilotSession;
      if (pilot?.origin === origin && pilot.wallets.has(address)) {
        try {
          pilotSession = await issueFundingSession(data.account);
        } catch {
          console.error("Test funding session creation failed.");
        }
        data.funding = pilotSession ? "signed-in" : "sign-in";
      }
      const response = reply(data);
      response.cookies.set(WALLET_COOKIE, session, { ...sessionCookie, maxAge: 30 * 86_400 });
      if (pilot) {
        response.cookies.set(FUNDING_SESSION_COOKIE, pilotSession || "", {
          ...sessionCookie, path: "/", maxAge: pilotSession ? 1800 : 0,
        });
      }
      return response;
    }
    case "walletTrade": {
      if (!wallet || typeof body.walletAddress !== "string" || !body.walletAddress) {
        return reply({ error: "Sign in with your wallet first." }, 401);
      }
      const error = await placeTrade(wallet, body);
      return error ? reply({ error }, 400) : reply(await snapshot(wallet));
    }
    case "setBalance": {
      if (!(await isAdminSession(admin))) return nativeForm ? adminRedirect() : reply({ error: "Sign in." }, 401);
      const balance = nativeForm
        ? (body.balance?.trim() ? Math.round(Number(body.balance) * 100) : NaN)
        : body.balance;
      const error = await setDemoBalance(admin, body.accountId, balance);
      if (nativeForm) return adminRedirect(error ? "balance" : undefined);
      return error ? reply({ error }, 400) : reply(await snapshot(undefined, true));
    }
    case "login": {
      if (body.username !== "admin" || body.password !== "admin") {
        return nativeForm ? adminRedirect("login") : reply({ error: "Incorrect demo credentials." }, 401);
      }
      const session = await createAdminSession(admin);
      if (!session) return nativeForm ? adminRedirect("unavailable") : reply({ error: "The demo has reached its session limit." }, 503);
      const response = nativeForm ? adminRedirect() : reply(await snapshot(undefined, true));
      response.cookies.set(DEMO_ADMIN_COOKIE, session, { ...adminCookie, maxAge: 28_800 });
      return response;
    }
    case "logout": {
      await endAdminSession(admin);
      const response = nativeForm ? adminRedirect() : reply({ ok: true });
      response.cookies.set(DEMO_ADMIN_COOKIE, "", { ...adminCookie, maxAge: 0 });
      return response;
    }
    case "start": {
      if (process.env.NODE_ENV === "production") return reply({ error: "Connect a wallet to start." }, 403);
      const current = await snapshot(user);
      if (current.account) return reply(current);
      const session = await createAccount();
      const response = reply(await snapshot(session));
      response.cookies.set(USER_COOKIE, session, { ...sessionCookie, maxAge: 30 * 86_400 });
      return response;
    }
    case "trade": {
      if (process.env.NODE_ENV === "production") return reply({ error: "Connect a wallet to trade." }, 403);
      if (!user) return reply({ error: "Start a demo account first." }, 401);
      const error = await placeTrade(user, body);
      return error ? reply({ error }, 400) : reply(await snapshot(user));
    }
    default:
      return reply({ error: "Unknown action." }, 400);
  }
}
