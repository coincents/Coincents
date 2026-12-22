import { describe, expect, it } from "vitest";
import {
  availableTestFunds,
  claimTestWithdrawal,
  newFundingLedger,
  recordVerifiedTestDeposit,
  requestTestWithdrawal,
  resolveTestWithdrawal,
} from "./ledger";

const account = { accountId: "tester", asset: "USDT", network: "ethereum" };
const deposit = { ...account, amount: "100000000", eventId: "deposit:0" };
const withdrawal = { ...account, amount: "25000000", destination: "destination", requestKey: "request-1" };
const payout = { ...withdrawal, eventId: "payout:0", operatorId: "approver", status: "PAID" };

describe("isolated test funding ledger", () => {
  it("credits a verified transfer once and does not credit a second account", () => {
    const ledger = newFundingLedger();
    expect(availableTestFunds(ledger, account)).toBe("0");
    recordVerifiedTestDeposit(ledger, deposit);
    recordVerifiedTestDeposit(ledger, deposit);
    expect(() => recordVerifiedTestDeposit(ledger, { ...deposit, accountId: "another" })).toThrow();
    expect(availableTestFunds(ledger, account)).toBe("100000000");
    expect(availableTestFunds(ledger, { ...account, network: "another" })).toBe("0");
  });

  it("reserves once and releases once when the approver rejects the request", () => {
    const ledger = newFundingLedger();
    recordVerifiedTestDeposit(ledger, deposit);
    const opened = requestTestWithdrawal(ledger, withdrawal);
    expect(requestTestWithdrawal(ledger, withdrawal)).toEqual(opened);
    expect(availableTestFunds(ledger, account)).toBe("75000000");
    expect(() => requestTestWithdrawal(ledger, { ...withdrawal, amount: "85000000", requestKey: "request-2" })).toThrow();
    const decision = { operatorId: "approver", status: "REJECTED" };
    resolveTestWithdrawal(ledger, opened.id, decision);
    resolveTestWithdrawal(ledger, opened.id, decision);
    expect(availableTestFunds(ledger, account)).toBe("100000000");
  });

  it("requires a matching payout and prevents reusing it for another request", () => {
    const ledger = newFundingLedger();
    recordVerifiedTestDeposit(ledger, deposit);
    const first = requestTestWithdrawal(ledger, withdrawal);
    const second = requestTestWithdrawal(ledger, { ...withdrawal, requestKey: "request-2" });
    expect(() => resolveTestWithdrawal(ledger, first.id, payout)).toThrow();
    claimTestWithdrawal(ledger, first.id, payout.operatorId);
    expect(() => claimTestWithdrawal(ledger, first.id, "another")).toThrow();
    expect(() => resolveTestWithdrawal(ledger, first.id, { ...payout, operatorId: "another" })).toThrow();
    expect(() => resolveTestWithdrawal(ledger, first.id, { operatorId: payout.operatorId, status: "REJECTED" })).toThrow();
    expect(() => resolveTestWithdrawal(ledger, first.id, { ...payout, destination: "different" })).toThrow();
    resolveTestWithdrawal(ledger, first.id, payout);
    resolveTestWithdrawal(ledger, first.id, payout);
    expect(() => resolveTestWithdrawal(ledger, second.id, payout)).toThrow();
    expect(availableTestFunds(ledger, account)).toBe("50000000");
    expect(first.status).toBe("PAID");
    expect(second.status).toBe("PENDING");
  });
});
