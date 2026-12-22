import { cookies } from "next/headers";
import TradeLab from "@/components/trade-lab/TradeLab";
import { DEMO_ADMIN_COOKIE, isAdminSession, snapshot } from "@/lib/trade-lab";

export const dynamic = "force-dynamic";

const errors = {
  login: "Incorrect demo credentials.",
  balance: "Couldn’t update the demo balance.",
  unavailable: "The demo has reached its session limit.",
};

export default async function TestAdminPage({ searchParams }) {
  const cookieStore = await cookies();
  const { error } = await searchParams;
  let initialData = null;
  let initialError = Object.hasOwn(errors, error) ? errors[error] : "";
  const session = cookieStore.get(DEMO_ADMIN_COOKIE)?.value;

  try {
    if (await isAdminSession(session)) initialData = await snapshot(undefined, true);
  } catch {
    initialError = "Couldn’t load the demo. Refresh to retry.";
  }

  return <TradeLab admin initialData={initialData} initialError={initialError} />;
}
