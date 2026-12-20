import { notFound } from "next/navigation";
import WalletTradeLab from "@/components/trade-lab/WalletTradeLab";

export default function TestDashboardPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <WalletTradeLab />;
}
