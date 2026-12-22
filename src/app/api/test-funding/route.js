import { NextResponse } from "next/server";
import { invitedAccounts, pilotOperator } from "@/lib/test-funding/access";
import { decimalAmount, fundingConfig, transferReference, validDestination } from "@/lib/test-funding/config";
import { claimTestWithdrawal, recordVerifiedTestDeposit, requestTestWithdrawal, resolveTestWithdrawal } from "@/lib/test-funding/ledger";
import { FUNDING_SESSION_COOKIE, fundingAccount } from "@/lib/test-funding/session";
import { withFundingLedger } from "@/lib/test-funding/store";

export const runtime = "nodejs";

export async function POST(request) {
  const config = fundingConfig();
  if (!config || request.headers.get("host") !== new URL(config.origin).host) {
    return new NextResponse(null, { status: 404 });
  }
  if (request.headers.get("origin") !== config.origin) return new NextResponse(null, { status: 403 });

  const form = await request.formData().catch(() => null);
  if (!form) return new NextResponse(null, { status: 400 });
  const action = form.get("action");
  const redirect = (path, result) => {
    const url = new URL(path, config.origin);
    url.searchParams.set("result", result);
    return NextResponse.redirect(url, 303);
  };

  if (action === "request") {
    try {
      const route = config.routes.find(({ id }) => id === form.get("route"));
      const destination = form.get("destination")?.trim();
      if (!route || !validDestination(route.network, destination)) throw new Error("Invalid destination.");
      const session = request.cookies.get(FUNDING_SESSION_COOKIE)?.value;
      const amount = decimalAmount(form.get("amount"), route.decimals);
      await withFundingLedger((state) => {
        const accountId = fundingAccount(state, session, config);
        if (!accountId) throw new Error("Wallet sign-in required.");
        return requestTestWithdrawal(state, {
          accountId, asset: route.asset, network: route.network, destination, amount, requestKey: form.get("requestKey"),
        });
      }, true);
      return redirect("/test-dashboard/funds/", "requested");
    } catch {
      return redirect("/test-dashboard/funds/", "request-failed");
    }
  }

  if (!["credit", "claim", "paid", "reject"].includes(action)) return new NextResponse(null, { status: 400 });
  const operatorId = await pilotOperator(request, config);
  if (!operatorId) return new NextResponse(null, { status: 403 });

  try {
    if (action === "credit") {
      const route = config.routes.find(({ id }) => id === form.get("route"));
      const accountId = form.get("accountId");
      if (!route || form.get("verified") !== "yes" ||
          !(await invitedAccounts(config)).some(({ id }) => id === accountId)) {
        throw new Error("Invalid deposit.");
      }
      await withFundingLedger((state) => recordVerifiedTestDeposit(state, {
        accountId, asset: route.asset, network: route.network,
        amount: decimalAmount(form.get("amount"), route.decimals),
        eventId: transferReference(route.network, form.get("reference")),
        operatorId,
      }), true);
    } else {
      await withFundingLedger((state) => {
        const requestId = form.get("withdrawalId");
        if (action === "claim") return claimTestWithdrawal(state, requestId, operatorId);
        if (action === "reject") {
          return resolveTestWithdrawal(state, requestId, {
            operatorId, status: "REJECTED", confirmedUnpaid: form.get("unpaid") === "yes",
          });
        }
        const withdrawal = state.withdrawals.find(({ id }) => id === requestId);
        if (!withdrawal || form.get("verified") !== "yes") throw new Error("Payout confirmation is required.");
        const { asset, network, destination, amount } = withdrawal;
        return resolveTestWithdrawal(state, requestId, {
          asset, network, destination, amount, operatorId, status: "PAID",
          eventId: transferReference(network, form.get("reference")),
        });
      }, true);
    }
    return redirect("/test-admin/funds/", "saved");
  } catch {
    return redirect("/test-admin/funds/", "update-failed");
  }
}
