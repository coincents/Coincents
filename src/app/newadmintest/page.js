"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    const controller = new AbortController();
    let timeout;

    async function refresh() {
      try {
        const response = await fetch("/api/admin/trades/", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 403 || response.status === 401) {
          setFeed(null);
          setNeedsAccess(true);
          setError(false);
          return;
        }
        if (!response.ok) throw new Error("Trade feed request failed");
        const result = await response.json();
        if (!result.success || !Array.isArray(result.trades)) throw new Error("Invalid trade feed");
        if (controller.signal.aborted) return;
        setFeed({ trades: result.trades, stats: result.stats, updatedAt: Date.now() });
        setNeedsAccess(false);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timeout = setTimeout(refresh, REFRESH_MS);
      }
    }

    refresh();
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, []);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Production trades</h1>
          <p>Read-only view · Refreshes every 5 seconds</p>
        </div>
        <a href="/admin/">Open admin dashboard</a>
      </header>

      {needsAccess && (
        <section className={styles.panel}>
          <h2>Admin sign-in required</h2>
          <p>Sign in with your existing admin account in a new tab. The trade feed will load here automatically.</p>
          <a href="/admin/sign-in/" target="_blank" rel="noopener noreferrer">Open admin sign-in ↗</a>
        </section>
      )}
      {error && (
        <p className={styles.error} role="status">
          {feed ? "Showing the last successful refresh. Reconnecting…" : "Trade feed unavailable. Retrying…"}
        </p>
      )}
      {!feed && !needsAccess && !error && <p role="status">Loading trades…</p>}

      {feed && (
        <>
          <section className={styles.stats} aria-label="Trade totals">
            {[
              ["Total", feed.stats.total],
              ["Pending", feed.stats.pending],
              ["Won", feed.stats.won],
              ["Lost", feed.stats.lost],
              ["Closed", feed.stats.closed],
            ].map(([label, value]) => (
              <div key={label}><span>{label}</span><strong>{value}</strong></div>
            ))}
          </section>
          <p className={styles.updated}>Last refreshed {formatTime(feed.updatedAt)}</p>
          {feed.trades.length === 0 ? <p>No production trades yet.</p> : (
            <div className={styles.tableWrap}>
              <table>
                <caption>Latest trades first</caption>
                <thead><tr>
                  <th scope="col">Trade ID</th><th scope="col">Account ID</th>
                  <th scope="col">Coin</th><th scope="col">Direction</th>
                  <th scope="col">Stake</th><th scope="col">Entry</th>
                  <th scope="col">Duration</th><th scope="col">Opened</th>
                  <th scope="col">Status</th><th scope="col">P&amp;L</th>
                  <th scope="col">Resolved</th>
                </tr></thead>
                <tbody>{feed.trades.map((trade) => (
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
          )}
        </>
      )}
    </main>
  );
}
