import { randomUUID } from "node:crypto";

const MAX_UNITS = 2n ** 256n - 1n;

export function newFundingLedger() {
  return { entries: [], withdrawals: [] };
}

function units(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,77}$/.test(value)) {
    throw new Error("Use a positive amount in asset base units.");
  }
  const amount = BigInt(value);
  if (amount > MAX_UNITS) throw new Error("Amount exceeds the supported range.");
  return amount;
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) throw new Error(label + " is required.");
}

function definedAccount({ accountId, asset, network }) {
  requireText(accountId, "Account");
  requireText(asset, "Asset");
  requireText(network, "Network");
}

export function availableTestFunds(ledger, { accountId, asset, network }) {
  return ledger.entries.reduce((balance, entry) => (
    entry.accountId === accountId && entry.asset === asset && entry.network === network
      ? balance + BigInt(entry.delta)
      : balance
  ), 0n).toString();
}

function addEntry(ledger, { accountId, asset, network }, type, delta, reference, at) {
  ledger.entries.push({ id: randomUUID(), accountId, asset, network, type, delta: delta.toString(), reference, at });
}

// The caller must verify finality, sender attribution, asset and destination on chain.
// eventId is the normalized transaction reference.
export function recordVerifiedTestDeposit(ledger, deposit, at = Date.now()) {
  definedAccount(deposit);
  requireText(deposit.eventId, "Verified transfer event ID");
  const amount = units(deposit.amount);
  const existing = ledger.entries.find((entry) =>
    entry.type === "deposit" && entry.network === deposit.network && entry.reference === deposit.eventId
  );
  if (existing) {
    if (existing.accountId !== deposit.accountId || existing.asset !== deposit.asset ||
        existing.delta !== deposit.amount) throw new Error("Transfer event is already assigned.");
    return existing;
  }

  addEntry(ledger, deposit, "deposit", amount, deposit.eventId, at);
  const entry = ledger.entries.at(-1);
  if (deposit.operatorId) entry.operatorId = deposit.operatorId;
  return entry;
}

export function requestTestWithdrawal(ledger, request, at = Date.now()) {
  definedAccount(request);
  requireText(request.destination, "Validated payout destination");
  requireText(request.requestKey, "Withdrawal request key");
  const amount = units(request.amount);
  const existing = ledger.withdrawals.find((row) =>
    row.accountId === request.accountId && row.requestKey === request.requestKey
  );
  if (existing) {
    if (existing.amount !== request.amount || existing.network !== request.network ||
        existing.asset !== request.asset || existing.destination !== request.destination) {
      throw new Error("This withdrawal request key is already in use.");
    }
    return existing;
  }
  if (BigInt(availableTestFunds(ledger, request)) < amount) throw new Error("Insufficient available funds.");

  const withdrawal = {
    id: randomUUID(),
    accountId: request.accountId,
    asset: request.asset,
    network: request.network,
    destination: request.destination,
    amount: request.amount,
    requestKey: request.requestKey,
    status: "PENDING",
    requestedAt: at,
  };
  addEntry(ledger, withdrawal, "withdrawal_reserved", -amount, withdrawal.id, at);
  ledger.withdrawals.push(withdrawal);
  return withdrawal;
}

export function claimTestWithdrawal(ledger, withdrawalId, operatorId, at = Date.now()) {
  requireText(operatorId, "Authorized operator");
  const request = ledger.withdrawals.find(({ id }) => id === withdrawalId);
  if (!request) throw new Error("Unknown withdrawal.");
  if (request.status === "PROCESSING" && request.claimedBy === operatorId) return request;
  if (request.status !== "PENDING") throw new Error("Withdrawal is already being processed or resolved.");
  request.status = "PROCESSING";
  request.claimedBy = operatorId;
  request.claimedAt = at;
  return request;
}

// A trusted caller authenticates the operator and verifies the manually sent payout.
export function resolveTestWithdrawal(ledger, withdrawalId, decision, at = Date.now()) {
  const request = ledger.withdrawals.find(({ id }) => id === withdrawalId);
  if (!request) throw new Error("Unknown withdrawal.");
  requireText(decision.operatorId, "Authorized operator");
  if (!["PAID", "REJECTED"].includes(decision.status)) throw new Error("Invalid withdrawal decision.");
  if (decision.status === "PAID") {
    requireText(decision.eventId, "Verified payout event ID");
    if (decision.network !== request.network || decision.asset !== request.asset ||
        decision.destination !== request.destination || decision.amount !== request.amount) {
      throw new Error("Payout does not match the withdrawal.");
    }
    if (ledger.withdrawals.some((row) => row.id !== request.id &&
      row.network === request.network && row.payoutEventId === decision.eventId)) {
      throw new Error("Payout event is already assigned.");
    }
  }

  if (request.status === decision.status && request.operatorId === decision.operatorId &&
      request.payoutEventId === (decision.status === "PAID" ? decision.eventId : undefined)) return request;

  const processing = request.status === "PROCESSING" && request.claimedBy === decision.operatorId;
  const cancellable = decision.status === "REJECTED" &&
    (request.status === "PENDING" || (processing && decision.confirmedUnpaid === true));
  if (!(decision.status === "PAID" ? processing : cancellable)) {
    throw new Error("This operator cannot resolve the withdrawal in its current state.");
  }

  if (decision.status === "REJECTED") {
    addEntry(ledger, request, "withdrawal_released", units(request.amount), request.id, at);
  } else {
    request.payoutEventId = decision.eventId;
  }
  request.status = decision.status;
  request.resolvedAt = at;
  request.operatorId = decision.operatorId;
  return request;
}
