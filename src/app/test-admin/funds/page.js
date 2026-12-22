import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { invitedAccounts, pilotOperator } from "@/lib/test-funding/access";
import { displayAmount, fundingConfig } from "@/lib/test-funding/config";
import { withFundingLedger } from "@/lib/test-funding/store";
import { DEMO_ADMIN_COOKIE, isAdminSession } from "@/lib/trade-lab";
import styles from "@/components/trade-lab/TradeLab.module.css";

export const dynamic = "force-dynamic";
const endpoint = "/api/test-funding/";

export default async function PilotAdminPage({ searchParams }) {
  const config = fundingConfig();
  if (!config) {
    const session = (await cookies()).get(DEMO_ADMIN_COOKIE)?.value;
    if (!(await isAdminSession(session))) redirect("/test-admin/");
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1>Test funding</h1>
          <a href="/test-admin/">Back to test admin</a>
        </header>
        <p>Deposits and withdrawals are unavailable in the demo.</p>
      </main>
    );
  }
  const operatorId = await pilotOperator({ headers: await headers() }, config);
  if (!operatorId) notFound();
  const [{ result }, accounts, data] = await Promise.all([
    searchParams, invitedAccounts(config),
    withFundingLedger(({ entries, withdrawals }) => ({ entries, withdrawals })),
  ]);
  const accountName = (id) => accounts.find((account) => account.id === id)?.name || id.slice(0, 8);
  const amount = (row, value) => {
    const route = config.routes.find(({ id }) => id === row.network + ":" + row.asset);
    return route ? displayAmount(value, route.decimals) + " " + row.asset : value + " base units";
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Test funding admin</h1>
        <a href="/test-admin/">Back to test admin</a>
      </header>
      {result === "saved" && <p role="status">Saved.</p>}
      {result === "update-failed" && <p role="alert">Update failed. Check the details and transfer reference.</p>}
      <form id="deposit" className={styles.panel} method="post" action={endpoint}>
        <h2>Credit a confirmed deposit</h2>
        <input type="hidden" name="action" value="credit" />
        <label>Account<select name="accountId" required>
          {accounts.map(({ id, name }) => <option key={id} value={id}>{name || id.slice(0, 8)} · {id.slice(0, 8)}</option>)}
        </select></label>
        <label>Asset and network<select name="route" required>
          {config.routes.map(({ id }) => <option key={id} value={id}>{id}</option>)}
        </select></label>
        <label>Amount<input name="amount" inputMode="decimal" required /></label>
        <label>Transaction reference<input name="reference" required /></label>
        <label><input type="checkbox" name="verified" value="yes" required />I checked the amount, receiving wallet, and transaction on-chain.</label>
        <button disabled={!accounts.length}>Credit deposit</button>
      </form>
      <section id="withdraw" className={styles.panel}>
        <h2>Withdrawals</h2>
        {data.withdrawals.length === 0 && <p>No requests.</p>}
        {data.withdrawals.slice().reverse().map((row) => (
          <details key={row.id} className={styles.accountGroup}>
            <summary>{accountName(row.accountId)} · {amount(row, row.amount)} · {row.status}</summary>
            {row.payoutEventId && <p>Payout: {row.payoutEventId}</p>}
            {row.status === "PENDING" && <form method="post" action={endpoint}>
              <input type="hidden" name="withdrawalId" value={row.id} />
              <button name="action" value="claim">Start processing</button>
            </form>}
            {row.status === "PROCESSING" && row.claimedBy === operatorId && <>
              <p>{row.network} · {row.destination}</p>
              <form method="post" action={endpoint} className={styles.accountDetails}>
                <input type="hidden" name="action" value="paid" />
                <input type="hidden" name="withdrawalId" value={row.id} />
                <label>Payout transaction hash<input name="reference" required /></label>
                <label><input type="checkbox" name="verified" value="yes" required />I sent and verified this payout.</label>
                <button>Mark paid</button>
              </form>
            </>}
            {(row.status === "PENDING" || (row.status === "PROCESSING" && row.claimedBy === operatorId)) && (
              <form method="post" action={endpoint}>
                <input type="hidden" name="withdrawalId" value={row.id} />
                {row.status === "PROCESSING" && (
                  <label><input type="checkbox" name="unpaid" value="yes" required />I confirmed no payout was sent.</label>
                )}
                <button className={styles.secondary} name="action" value="reject">Reject and release funds</button>
              </form>
            )}
          </details>
        ))}
      </section>
      <section className={styles.panel}>
        <h2>Deposits</h2>
        {data.entries.filter(({ type }) => type === "deposit").slice().reverse().map((row) => (
          <p key={row.id}>{accountName(row.accountId)} · {amount(row, row.delta)} · {row.reference}</p>
        ))}
      </section>
    </main>
  );
}
