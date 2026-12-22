"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import TradePriceChart from "./TradePriceChart";
import styles from "./TradeLab.module.css";

const endpoint = "/api/trade-lab/";
const credits = (amount) => (amount / 100).toFixed(2);
const time = (timestamp) => new Date(timestamp).toISOString().slice(11, 19);

export default function TradeLab({ admin = false, wallet, initialData = null, initialError = "" }) {
  const view = admin ? "admin" : wallet ? "wallet" : "user";
  const [asset, setAsset] = useState("ETH");
  const [data, setData] = useState(initialData);
  const [ready, setReady] = useState(admin);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [stake, setStake] = useState("25");
  const [duration, setDuration] = useState("10");
  const writing = useRef(false);
  const revision = useRef(0);

  const signedInAdmin = admin && Boolean(data);
  useEffect(() => {
    if (admin && !signedInAdmin) return;
    let timer;
    const controller = new AbortController();

    async function refresh() {
      const startedAt = revision.current;
      try {
        if (writing.current) return;
        const response = await fetch(admin ? "/test-admin/feed/" : endpoint + "?view=" + view, {
          signal: controller.signal,
          cache: "no-store",
        });
        const result = await response.json();
        if (startedAt !== revision.current || controller.signal.aborted) return;
        if (!response.ok && response.status !== 401) throw new Error(result.error);
        setData(response.ok ? result : null);
        setReady(true);
        setError((current) => current === "Live updates are unavailable." ? "" : current);
      } catch (error) {
        if (!controller.signal.aborted && startedAt === revision.current) {
          setError(admin ? "Live updates are unavailable." : error.message);
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 3000);
      }
    }

    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [view, admin, signedInAdmin]);

  async function post(body) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  async function send(body) {
    if (writing.current) return;
    writing.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    try {
      if (body.action === "walletSignIn") {
        const challenge = await post({
          action: "walletChallenge",
          address: wallet.address,
          chainId: wallet.chainId,
        });
        const signature = await wallet.signMessageAsync({ message: challenge.message });
        setData(await post({ action: "walletVerify", id: challenge.id, signature }));
      } else {
        const result = await post(body);
        setData(body.action === "logout" ? null : result);
      }
    } catch (error) {
      setError(error.shortMessage || error.message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const tradesByAccount = useMemo(() => {
    const grouped = new Map();
    if (!admin || !data) return grouped;
    for (const trade of data.trades) {
      if (!grouped.has(trade.accountId)) grouped.set(trade.accountId, []);
      grouped.get(trade.accountId).push(trade);
    }
    return grouped;
  }, [admin, data]);

  const adminAccounts = data?.accounts ?? [];
  const walletAccounts = adminAccounts
    .filter((account) => account.walletLabel)
    .sort((first, second) => (second.createdAt ?? 0) - (first.createdAt ?? 0));
  const otherAccounts = adminAccounts.filter((account) => !account.walletLabel);

  const walletSignedIn = !wallet || Boolean(wallet.address &&
    data?.account?.walletAddress === wallet.address);

  const needsName = !admin && walletSignedIn && Boolean(data?.account && !data.account.name);
  const canTrade = !admin && data?.account?.balance >= Number(stake) * 100;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.label}>Simulation · demo credits</p>
          <h1>{admin ? "Test admin" : wallet ? "Test dashboard" : "Trade Lab"}</h1>
        </div>
        {wallet ? wallet.connectButton : (
          <a href={admin ? "/test-dashboard/" : "/test-admin/"}>{admin ? "Test dashboard" : "Admin view"}</a>
        )}
      </header>

      {wallet && (
        <nav className={styles.fundingActions} aria-label="Test funding">
          <a href="/test-dashboard/funds/#deposit">Deposit</a>
          <a href="/test-dashboard/funds/#withdraw">Withdraw</a>
        </nav>
      )}

      {signedInAdmin && (
        <nav className={styles.fundingActions} aria-label="Test funding management">
          <a href="/test-admin/funds/#deposit">Deposits</a>
          <a href="/test-admin/funds/#withdraw">Withdrawals</a>
        </nav>
      )}

      {error && <p role="alert" className={styles.error}>
        {error}{error === "Live updates are unavailable." && <> <a href="/test-admin/">Refresh</a></>}
      </p>}
      {!ready && <p role="status">Loading the trade lab…</p>}

      {ready && admin && !data && (
        <form className={styles.panel} method="post" action={endpoint}>
          <input type="hidden" name="action" value="login" />
          <h2>Demo admin sign-in</h2>
          <label>Username<input name="username" autoComplete="username" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button disabled={busy}>Sign in</button>
        </form>
      )}

      {ready && !admin && !wallet && data && !data.account && (
        <section className={styles.panel}>
          <h2>Open a demo account</h2>
          <button disabled={busy} onClick={() => send({ action: "start" })}>Start trading</button>
        </section>
      )}

      {wallet && ready && !walletSignedIn && (
        <section className={styles.panel}>
          {wallet.address ? (
            <button disabled={busy} onClick={() => send({ action: "walletSignIn" })}>Sign in with wallet</button>
          ) : <p>Connect a wallet to start.</p>}
        </section>
      )}

      {needsName && (
        <form className={styles.panel} onSubmit={(event) => {
          event.preventDefault();
          const name = new FormData(event.currentTarget).get("name");
          send({ action: "setName", view, name });
        }}>
          <label>
            Display name
            <input name="name" autoComplete="nickname" maxLength={48} required />
          </label>
          <p className={styles.label}>Shown in the demo admin. You can use a nickname.</p>
          <button disabled={busy}>Continue</button>
        </form>
      )}

      {data && (admin || (data.account && walletSignedIn && !needsName)) && (
        <>
          <section className={styles.panel}>
            <div className={styles.stats}>
              {!wallet && <div><p className={styles.label}>Simulated price</p><strong>{credits(data.prices?.[asset] ?? data.price)}</strong></div>}
              {admin ? (
                <div><p className={styles.label}>Verified wallets</p><strong>{walletAccounts.length}</strong></div>
              ) : (
                <div><p className={styles.label}>{data.account.name} · Available demo credits</p><strong>{credits(data.account.balance)}</strong></div>
              )}
              {wallet && data.funding === "sign-in" && (
                <button disabled={busy} onClick={() => send({ action: "walletSignIn" })}>Verify wallet for test funds</button>
              )}
              {admin && <form method="post" action={endpoint}>
                <button className={styles.secondary} name="action" value="logout">Sign out</button>
              </form>}
            </div>
            {wallet && data.prices?.[asset] != null && (
              <TradePriceChart asset={asset} now={data.now} price={data.prices[asset]} trades={data.trades} />
            )}
            {!admin && (
              <form className={styles.controls} onSubmit={(event) => {
                event.preventDefault();
                send({
                  action: wallet ? "walletTrade" : "trade",
                  walletAddress: wallet?.address,
                  asset,
                  direction: event.nativeEvent.submitter.value,
                  stake: Number(stake) * 100,
                  duration: Number(duration),
                });
              }}>
                {wallet && <label>Coin<select value={asset} onChange={(event) => setAsset(event.target.value)}>
                  <option value="BTC">Bitcoin</option>
                  <option value="ETH">Ethereum</option>
                  <option value="SOL">Solana</option>
                </select></label>}
                <label>Stake in credits<input type="number" min="5" max="1000" step="1" required value={stake} onChange={(event) => setStake(event.target.value)} /></label>
                <label>Duration<select value={duration} onChange={(event) => setDuration(event.target.value)}>
                  <option value="10">10 seconds</option>
                  <option value="30">30 seconds</option>
                  <option value="60">60 seconds</option>
                </select></label>
                <button disabled={busy || !canTrade} value="UP">Trade up</button>
                <button disabled={busy || !canTrade} value="DOWN" className={styles.secondary}>Trade down</button>
              </form>
            )}
            {!admin && data.account.balance === 0 && <p className={styles.label}>Your demo balance is zero.</p>}
            <p className={styles.label}>Trades settle at expiry. Wins earn 20% of the stake. Ties return the stake.</p>
          </section>

          {admin ? (
            <>
              <section className={styles.panel}>
                <h2>Test wallets</h2>
                {walletAccounts.length === 0 ? <p>No wallets have signed in yet.</p> : walletAccounts.map((account) => (
                  <AccountGroup key={account.id} account={account} trades={tradesByAccount.get(account.id) ?? []} />
                ))}
              </section>
              {otherAccounts.length > 0 && (
                <section className={styles.panel}>
                  <h2>Other demo accounts</h2>
                  {otherAccounts.map((account) => (
                    <AccountGroup key={account.id} account={account} trades={tradesByAccount.get(account.id) ?? []} />
                  ))}
                </section>
              )}
            </>
          ) : (
            <section className={styles.panel}>
              <h2>Trades</h2>
              <TradeTable trades={data.trades} />
            </section>
          )}
        </>
      )}
    </main>
  );
}

function AccountGroup({ account, trades }) {
  const [expanded, setExpanded] = useState(false);
  const accountNumber = account.id.slice(0, 8);

  return (
    <details className={styles.accountGroup} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <strong>{account.name || (account.walletLabel ? "Name pending" : `Account ${accountNumber}`)}</strong>
        {account.walletLabel && <span> · {account.walletLabel}</span>}
        <span> · {accountNumber} · {credits(account.balance)} credits · {trades.length} {trades.length === 1 ? "trade" : "trades"}</span>
      </summary>
      {expanded && (
        <div className={styles.accountDetails}>
          <form className={styles.balanceEdit} method="post" action={endpoint}>
            <input type="hidden" name="action" value="setBalance" />
            <input type="hidden" name="accountId" value={account.id} />
            <input name="balance" type="number" min="0" max="1000000" step=".01"
              aria-label={`New balance for ${accountNumber}`} placeholder="New balance" required />
            <button>Update balance</button>
          </form>
          <TradeTable trades={trades} />
        </div>
      )}
    </details>
  );
}

function TradeTable({ trades }) {
  if (trades.length === 0) return <p>No trades yet.</p>;
  return (
    <div className={styles.tableWrap}>
      <table>
        <thead><tr>
          <th scope="col">Coin</th><th scope="col">Direction</th><th scope="col">Stake</th>
          <th scope="col">Entry</th><th scope="col">Close</th>
          <th scope="col">Expiry (UTC)</th><th scope="col">Status</th><th scope="col">P&L</th>
        </tr></thead>
        <tbody>{trades.map((trade) => (
          <tr key={trade.id}>
            <td>{trade.asset ?? "ETH"}</td><td>{trade.direction}</td><td>{credits(trade.stake)}</td>
            <td>{credits(trade.openPrice)}</td>
            <td>{trade.closePrice == null ? "—" : credits(trade.closePrice)}</td>
            <td>{time(trade.expiresAt)}</td><td>{trade.status}</td>
            <td>{trade.pnl == null ? "—" : credits(trade.pnl)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
