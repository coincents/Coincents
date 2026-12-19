"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./TradeLab.module.css";

const endpoint = "/api/trade-lab/";
const credits = (amount) => (amount / 100).toFixed(2);
const time = (timestamp) => new Date(timestamp).toLocaleTimeString();

export default function TradeLab({ admin = false }) {
  const [data, setData] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stake, setStake] = useState("25");
  const [duration, setDuration] = useState("10");
  const writing = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    let timer;
    const controller = new AbortController();

    async function refresh() {
      const startedAt = revision.current;
      try {
        if (writing.current) return;
        const response = await fetch(admin ? endpoint + "?view=admin" : endpoint, {
          signal: controller.signal,
          cache: "no-store",
        });
        const result = await response.json();
        if (startedAt !== revision.current || controller.signal.aborted) return;
        if (!response.ok && response.status !== 401) throw new Error(result.error);
        setData(response.ok ? result : null);
        setReady(true);
      } catch (error) {
        if (!controller.signal.aborted && startedAt === revision.current) {
          setError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1000);
      }
    }

    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [admin]);

  async function send(body) {
    if (writing.current) return;
    writing.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setData(body.action === "logout" ? null : result);
    } catch (error) {
      setError(error.message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.label}>Local simulation · demo credits</p>
          <h1>{admin ? "Trade Lab Admin" : "Trade Lab"}</h1>
        </div>
        <a href={admin ? "/trade-lab/" : "/ops-lab/"}>{admin ? "User view" : "Admin view"}</a>
      </header>

      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!ready && <p role="status">Loading the trade lab…</p>}

      {ready && admin && !data && (
        <form className={styles.panel} onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          send({ action: "login", username: form.get("username"), password: form.get("password") });
        }}>
          <h2>Demo admin sign-in</h2>
          <label>Username<input name="username" autoComplete="username" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button disabled={busy}>Sign in</button>
        </form>
      )}

      {ready && !admin && data && !data.account && (
        <section className={styles.panel}>
          <h2>Open a demo account</h2>
          <p>Start with 1,000 credits and place a timed trade against the simulated price.</p>
          <button disabled={busy} onClick={() => send({ action: "start" })}>Start trading</button>
        </section>
      )}

      {data && (admin || data.account) && (
        <>
          <section className={styles.panel}>
            <div className={styles.stats}>
              <div><p className={styles.label}>Simulated price</p><strong>{credits(data.price)}</strong></div>
              {admin ? (
                <div><p className={styles.label}>Demo accounts</p><strong>{data.accounts.length}</strong></div>
              ) : (
                <div><p className={styles.label}>Available credits</p><strong>{credits(data.account.balance)}</strong></div>
              )}
              {admin && <button className={styles.secondary} disabled={busy} onClick={() => send({ action: "logout" })}>Sign out</button>}
            </div>
            {!admin && (
              <form className={styles.controls} onSubmit={(event) => {
                event.preventDefault();
                send({
                  action: "trade",
                  direction: event.nativeEvent.submitter.value,
                  stake: Number(stake) * 100,
                  duration: Number(duration),
                });
              }}>
                <label>Stake in credits<input type="number" min="5" max="1000" step="1" required value={stake} onChange={(event) => setStake(event.target.value)} /></label>
                <label>Duration<select value={duration} onChange={(event) => setDuration(event.target.value)}>
                  <option value="10">10 seconds</option>
                  <option value="30">30 seconds</option>
                  <option value="60">60 seconds</option>
                </select></label>
                <button disabled={busy} value="UP">Trade up</button>
                <button disabled={busy} value="DOWN" className={styles.secondary}>Trade down</button>
              </form>
            )}
            <p className={styles.label}>Trades settle at expiry. Wins earn 20% of the stake. Ties return the stake.</p>
          </section>

          {admin && data.accounts.length > 0 && (
            <section className={styles.panel}>
              <h2>Account balances</h2>
              <ul className={styles.accounts}>{data.accounts.map((account) => (
                <li key={account.id}>{account.id.slice(0, 8)} <strong>{credits(account.balance)} credits</strong></li>
              ))}</ul>
            </section>
          )}

          <section className={styles.panel}>
            <h2>Trades</h2>
            {data.trades.length === 0 ? <p>No trades yet.</p> : (
              <div className={styles.tableWrap}>
                <table>
                  <thead><tr>
                    {admin && <th scope="col">Account</th>}
                    <th scope="col">Direction</th><th scope="col">Stake</th>
                    <th scope="col">Entry</th><th scope="col">Close</th>
                    <th scope="col">Expiry</th><th scope="col">Status</th><th scope="col">P&L</th>
                  </tr></thead>
                  <tbody>{data.trades.map((trade) => (
                    <tr key={trade.id}>
                      {admin && <td>{trade.accountId.slice(0, 8)}</td>}
                      <td>{trade.direction}</td><td>{credits(trade.stake)}</td>
                      <td>{credits(trade.openPrice)}</td>
                      <td>{trade.closePrice == null ? "—" : credits(trade.closePrice)}</td>
                      <td>{time(trade.expiresAt)}</td><td>{trade.status}</td>
                      <td>{trade.pnl == null ? "—" : credits(trade.pnl)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
