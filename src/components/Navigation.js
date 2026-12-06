"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Navigation.module.css";

const links = [
  {
    href: "/portfolio",
    label: "Portfolio",
    icon: "M19 8V5H6a2 2 0 0 0 0 4h13a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V7m16 5h-4a2 2 0 0 0 0 4h4",
  },
  {
    href: "/market",
    label: "Market",
    icon: "M3 4v16h18M7 15l4-4 4 2 5-6m-4 0h4v4",
  },
  {
    href: "/ai-trading",
    label: "AI Trading",
    icon: "M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: "M4 7h7m4 0h5M4 17h3m4 0h9m-5-10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-4 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  },
];

export function DashboardHeader() {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.logo}>WalletBase</Link>
      <ConnectButton />
    </header>
  );
}

export default function Navigation() {
  const pathname = usePathname()?.replace(/\/$/, "");

  return (
    <nav className={styles.nav} aria-label="Dashboard navigation">
      <div className={styles.links}>
        {links.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={href}
            className={styles.navLink}
            aria-current={pathname === href ? "page" : undefined}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <path d={icon} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
