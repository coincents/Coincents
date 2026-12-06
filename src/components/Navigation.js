"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Navigation.module.css";

const links = [
  { href: "/market", label: "Market" },
  { href: "/ai-trading", label: "AI Trading" },
  { href: "/settings", label: "Settings" },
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
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className={styles.navLink}
            aria-current={pathname === href ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
