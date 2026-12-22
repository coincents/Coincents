import { withLabState } from "@/lib/trade-lab-store";

export async function pilotOperator(request, config) {
  const { requireAdmin } = await import("@/lib/auth");
  const auth = await requireAdmin(request);
  const id = auth.session?.user?.id;
  return auth.ok && config.admins.has(id) ? id : null;
}

export function invitedAccounts(config) {
  return withLabState((state) => ({
    changed: false,
    result: state.accounts
      .filter(({ walletAddress }) => config.wallets.has(walletAddress))
      .map(({ id, name }) => ({ id, name })),
  }));
}
