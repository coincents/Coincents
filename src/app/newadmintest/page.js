"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import styles from "./trades.module.css";

const REFRESH_MS = 5000;
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});

function formatNumber(value) {
  return Number.isFinite(value) ? currency.format(value) : "—";
}

function formatTime(value) {
  return value ? dateTime.format(new Date(value)) : "—";
}

export default function NewAdminTestPage() {
  const [feed, setFeed] = useState(null);
  const [needsAccess, setNeedsAccess] = useState(false);
  const [error, setError] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [sessionVersion, setSessionVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timeout;
    let accessDenied = false;

    async function refresh() {
      try {
        const response = await fetch("/api/admin/trades/", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 403 || response.status === 401) {
          accessDenied = true;
          setFeed(null);
          setNeedsAccess(true);
          setError(false);
          if (sessionVersion > 0) setSignInError("Admin access required.");
          return;
        }
        if (!response.ok) throw new Error("Trade feed request failed");
        const result = await response.json();
        if (!result.success || !Array.isArray(result.trades)) throw new Error("Invalid trade feed");
        if (controller.signal.aborted) return;
        setFeed(result.trades);
        setNeedsAccess(false);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted && !accessDenied) timeout = setTimeout(refresh, REFRESH_MS);
      }
    }

    refresh();
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [sessionVersion]);

  async function signIn(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const identifier = fields.get("identifier").trim();
    const password = fields.get("password");
    setSigningIn(true);
    setSignInError("");

    try {
      const result = identifier.includes("@")
        ? await authClient.signIn.email({ email: identifier, password })
        : await authClient.signIn.username({ username: identifier, password });
      if (result.error) {
        setSignInError("Sign-in failed. Check your credentials.");
        return;
      }
      form.reset();
      setSessionVersion((version) => version + 1);
    } catch {
      setSignInError("Sign-in unavailable. Try again.");
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <main className={styles.page}>
      <h1>{needsAccess ? "Sign in" : "Trades"}</h1>

      {needsAccess && (
        <form className={styles.signIn} onSubmit={signIn}>
          <label>
            Username or email
            <input name="identifier" autoComplete="username" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {signInError && <p className={styles.error} role="alert">{signInError}</p>}
          <button disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in"}</button>
        </form>
      )}
      {error && <p className={styles.error} role="status">Couldn’t refresh trades. Retrying…</p>}
      {!feed && !needsAccess && !error && <p role="status">Loading…</p>}

      {feed && (
        feed.length === 0 ? <p>No trades yet.</p> : (
          <div className={styles.tableWrap}>
            <table>
              <thead><tr>
                <th scope="col">Trade ID</th><th scope="col">Account ID</th>
                <th scope="col">Coin</th><th scope="col">Direction</th>
                <th scope="col">Stake</th><th scope="col">Entry</th>
                <th scope="col">Duration</th><th scope="col">Opened</th>
                <th scope="col">Status</th><th scope="col">P&amp;L</th>
                <th scope="col">Resolved</th>
              </tr></thead>
              <tbody>{feed.map((trade) => (
                <tr key={trade.id}>
                  <td className={styles.identifier} title={trade.id}>{trade.id.slice(-8)}</td>
                  <td className={styles.identifier} title={trade.userId}>{trade.userId?.slice(-8) ?? "—"}</td>
                  <td>{trade.coin}</td><td>{trade.direction}</td>
                  <td>{formatNumber(trade.amount)}</td><td>{formatNumber(trade.priceOpen)}</td>
                  <td>{Number.isFinite(trade.timeframe) ? `${trade.timeframe}s` : "—"}</td>
                  <td>{formatTime(trade.createdAt)}</td>
                  <td><span className={styles.status} data-status={trade.status}>{trade.status}</span></td>
                  <td>{formatNumber(trade.pnl)}</td><td>{formatTime(trade.resolvedAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      )}
    </main>
  );
}
