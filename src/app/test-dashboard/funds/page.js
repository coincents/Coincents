import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { displayAmount, fundingConfig } from "@/lib/test-funding/config";
import { availableTestFunds } from "@/lib/test-funding/ledger";
import { FUNDING_SESSION_COOKIE, fundingAccount } from "@/lib/test-funding/session";
import { withFundingLedger } from "@/lib/test-funding/store";
import styles from "@/components/trade-lab/TradeLab.module.css";

export const dynamic = "force-dynamic";

export default async function PilotFundsPage({ searchParams }) {
  const config = fundingConfig();
  const session = config && (await cookies()).get(FUNDING_SESSION_COOKIE)?.value;
  const data = session ? await withFundingLedger((ledger) => {
    const accountId = fundingAccount(ledger, session, config);
    if (!accountId) return null;
    return {
      routes: config.routes.map((route) => ({
        ...route, balance: availableTestFunds(ledger, { accountId, ...route }),
      })),
      withdrawals: ledger.withdrawals.filter((row) => row.accountId === accountId),
    };
  }) : null;
  if (!data) {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1>Test funding</h1>
          <a href="/test-dashboard/">Back to dashboard</a>
        </header>
        <p>{config ? "Verify an invited wallet on the test dashboard to use deposits and withdrawals." : "Deposits and withdrawals are unavailable in the demo."}</p>
      </main>
    );
  }
  const { result } = await searchParams;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Test funding</h1>
        <a href="/test-dashboard/">Back to dashboard</a>
      </header>
      {result === "requested" && <p role="status">Withdrawal requested.</p>}
      {result === "request-failed" && <p role="alert">Request failed. Check your available balance and destination.</p>}
      <section id="deposit" className={styles.panel}>
        <h2>Deposit</h2>
        <p>After sending, give the pilot operator your display name and transaction reference so they can credit your account.</p>
        {data.routes.map(({ id, asset, network, address, balance, decimals }) => (
          <details key={id} className={styles.accountGroup}>
            <summary>{asset} · {network} · {displayAmount(balance, decimals)} available</summary>
            <p style={{ overflowWrap: "anywhere" }}>{address}</p>
          </details>
        ))}
      </section>
      <form id="withdraw" className={styles.panel} method="post" action="/api/test-funding/">
        <h2>Request a withdrawal</h2>
        <input type="hidden" name="action" value="request" />
        <input type="hidden" name="requestKey" value={randomUUID()} />
        <label>Asset and network<select name="route" required>
          {data.routes.map(({ id, asset, network }) => <option key={id} value={id}>{asset} · {network}</option>)}
        </select></label>
        <label>Amount<input name="amount" inputMode="decimal" required /></label>
        <label>Destination address<input name="destination" required /></label>
        <button>Request withdrawal</button>
      </form>
      {data.withdrawals.length > 0 && <section className={styles.panel}>
        <h2>Withdrawal history</h2>
        {data.withdrawals.slice().reverse().map((row) => {
          const selected = config.routes.find(({ id }) => id === row.network + ":" + row.asset);
          return <p key={row.id}>{selected ? displayAmount(row.amount, selected.decimals) : row.amount + " base units"} {row.asset} · {row.status}{row.payoutEventId && <> · {row.payoutEventId}</>}</p>;
        })}
      </section>}
    </main>
  );
}
