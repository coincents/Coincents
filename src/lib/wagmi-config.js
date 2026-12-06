import { mainnet, polygon, optimism, arbitrum, base } from "wagmi/chains";
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { injectedWallet } from "@rainbow-me/rainbowkit/wallets";

const projectId = process.env.NEXT_PUBLIC_PROJECT_ID?.trim();
const hasWalletConnectProject = /^[a-f0-9]{32}$/i.test(projectId ?? "") &&
  !/^0+$/.test(projectId);

export const rainbowKitConfig = getDefaultConfig({
  appName: "WalletBase",
  projectId: hasWalletConnectProject ? projectId : undefined,
  // Browser extensions can connect directly while developing without a relay project.
  wallets: hasWalletConnectProject
    ? undefined
    : [{ groupName: "Browser", wallets: [injectedWallet] }],
  chains: [mainnet, polygon, optimism, arbitrum, base],
  ssr: true,
});
