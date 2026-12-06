"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import Navigation, { DashboardHeader } from "@/components/Navigation";
import DashboardLoading from "@/components/DashboardLoading";
import styles from "./DashboardShell.module.css";

export default function DashboardShell({ children }) {
  const { status, isConnected } = useAccount();
  const router = useRouter();
  const [hasSession, setHasSession] = useState(false);
  const [isChecking, setIsChecking] = useState(true);

  // Check for Better Auth session (email/password users)
  useEffect(() => {
    const checkSession = async () => {
      try {
        if (!authClient) {
          setHasSession(false);
          return;
        }
        const { data } = await authClient.getSession();
        setHasSession(!!data?.session);
      } catch (error) {
        setHasSession(false);
      } finally {
        setIsChecking(false);
      }
    };
    checkSession();
  }, []);

  useEffect(() => {
    // Only redirect when clearly disconnected AND no Better Auth session
    if (!isChecking && status === "disconnected" && !hasSession) {
      router.replace("/");
    }
  }, [status, hasSession, isChecking, router]);

  // Allow access if wallet connected OR has Better Auth session
  if (isChecking || (status !== "connected" && !isConnected && !hasSession)) {
    return <DashboardLoading />;
  }

  return (
    <div className={styles.shell}>
      <DashboardHeader />
      <div className={styles.content}>{children}</div>
      <Navigation />
    </div>
  );
}
