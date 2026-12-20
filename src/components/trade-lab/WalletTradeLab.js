"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { useState } from "react";
import { ConnectButton, darkTheme, getDefaultConfig, RainbowKitProvider } from "@rainbow-me/rainbowkit";
import { injectedWallet } from "@rainbow-me/rainbowkit/wallets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStorage, WagmiProvider, useAccount, useSignMessage } from "wagmi";
import { mainnet, polygon, optimism, arbitrum, base } from "wagmi/chains";
import TradeLab from "./TradeLab";

const projectId = process.env.NEXT_PUBLIC_PROJECT_ID?.trim();
const hasProject = /^[a-f0-9]{32}$/i.test(projectId ?? "") && !/^0+$/.test(projectId);
const config = getDefaultConfig({
  appName: "Coincents Trade Lab",
  projectId: hasProject ? projectId : undefined,
  wallets: hasProject ? undefined : [{ groupName: "Browser", wallets: [injectedWallet] }],
  chains: [mainnet, polygon, optimism, arbitrum, base],
  storage: createStorage({
    key: "coincents-trade-lab",
    storage: typeof window === "undefined" ? undefined : window.localStorage,
  }),
  ssr: true,
});
const theme = darkTheme({ accentColor: "#c6f66b", accentColorForeground: "#101410" });

function Dashboard() {
  const { address, chainId, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  return (
    <TradeLab wallet={{
      address: isConnected ? address?.toLowerCase() : undefined,
      chainId,
      signMessageAsync,
      connectButton: <ConnectButton showBalance={false} />,
    }} />
  );
}

export default function WalletTradeLab() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={theme}>
          <Dashboard />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
