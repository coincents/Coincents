import { notFound } from "next/navigation";
import TradeLab from "@/components/trade-lab/TradeLab";

export const dynamic = "force-dynamic";

export default function OpsLabPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <TradeLab admin />;
}
