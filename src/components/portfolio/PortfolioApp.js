"use client";

import styles from "../../styles/Landing.module.css";
import dashboard from "./PortfolioDashboard.module.css";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccount } from "wagmi";
import { ethers } from "ethers";
import QRCode from "qrcode";
import { RECEIVING_ADDRESSES } from "@/lib/config";
import { getBitcoinBalance } from "@/lib/bitcoin-simple";
import {
  getUSDTBalance,
  getUSDCBalance,
  transferUSDT,
  transferUSDC,
  getTokenInfo,
} from "@/lib/usdt-transactions";
import {
  createTransaction,
  createDeposit,
  createWithdrawal,
} from "@/lib/user-actions";
import { authClient } from "@/lib/auth-client";
import { useSIWE } from "@/hooks/useSIWE";

export default function PortfolioApp() {
  const router = useRouter();
  const { address: rkAddress, isConnected } = useAccount();
  
  // SIWE authentication
  const { signIn: siweSignIn, isAuthenticating: isSIWEAuthenticating, error: siweError } = useSIWE();

  // Local state for user data and session
  const [session, setSession] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [backendUser, setBackendUser] = useState(null);
  const [isLoadingUser, setIsLoadingUser] = useState(false);
  const [isSessionLoading, setIsSessionLoading] = useState(true); // Wait for session check
  const [hasAttemptedSIWE, setHasAttemptedSIWE] = useState(false);
  const [authError, setAuthError] = useState(null);
  
  // Computed values
  const userId = authUser?.id || backendUser?.id;

  const [cryptoData, setCryptoData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [assetQuery, setAssetQuery] = useState("");
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showProofModal, setShowProofModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [selectedToken, setSelectedToken] = useState("ETH");
  const [isProcessing, setIsProcessing] = useState(false);
  const [withdrawToAddress, setWithdrawToAddress] = useState("");
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [transactionHash, setTransactionHash] = useState("");
  const [transactionScreenshot, setTransactionScreenshot] = useState(null);
  const [depositAddresses, setDepositAddresses] = useState({
    BTC: RECEIVING_ADDRESSES.BTC,
    ETH: RECEIVING_ADDRESSES.ETH,
    USDT: RECEIVING_ADDRESSES.USDT,
    USDC: RECEIVING_ADDRESSES.ETH,
    BNB: RECEIVING_ADDRESSES.ETH,
    SOL: "",
  });

  const [balances, setBalances] = useState({
    ETH: "0.0000",
    BTC: "0.00000000",
    BNB: "0.0000",
    SOL: "0.0000",
    USDT: "0.00",
    USDC: "0.00",
  });
  const [usdBalances, setUsdBalances] = useState({
    ETH: 0,
    BTC: 0,
    BNB: 0,
    SOL: 0,
    USDT: 0,
    USDC: 0,
    total: 0,
  });
  const [prices, setPrices] = useState({});
  const [lastPriceUpdate, setLastPriceUpdate] = useState(null);

  // Check for existing session on mount
  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data } = await authClient.getSession();
        if (data?.session && data?.user) {
          setSession(data.session);
          setAuthUser(data.user);

          // Also load backend user data immediately
          try {
            const res = await fetch(`/api/users?userId=${data.user.id}`, {
              credentials: "include",
            });
            const userData = await res.json();
            if (userData?.success && userData.user) {
              setBackendUser(userData.user);
            }
          } catch (e) {
            console.warn("Failed to load backend user", e);
          }
        }
      } catch (error) {
        // No active session - user needs to connect wallet
      } finally {
        setIsSessionLoading(false);
      }
    };
    checkSession();
  }, []);

  // Handle SIWE authentication when wallet connects
  useEffect(() => {
    const handleWalletAuth = async () => {
      // Wait for session check to complete before deciding on SIWE
      if (isSessionLoading) {
        return;
      }

      if (!isConnected || !rkAddress) {
        setBackendUser(null);
        setHasAttemptedSIWE(false);
        return;
      }

      // Check if already authenticated with Better Auth (email/password or SIWE)
      // Note: session is the session object, authUser is the user object
      if (session && authUser) {
        // Check if user has ethereumAddress linked (via backendUser which is more reliable)
        const userEthAddress = backendUser?.ethereumAddress || authUser?.ethereumAddress;

        // If user has no ethereumAddress, they're authenticated via email/password
        // Skip SIWE and just load their user data
        if (!userEthAddress) {
          // User authenticated via email/password, skip SIWE
          if (!backendUser) {
            try {
              const res = await fetch(`/api/users?userId=${authUser.id}`, {
                credentials: "include",
              });
              const userData = await res.json();
              if (userData?.success && userData.user) {
                setBackendUser(userData.user);
              }
            } catch (e) {
              console.warn("Failed to load user data", e);
            }
          }
          return;
        }

        // Check if the session wallet matches connected wallet
        const sessionWallet = userEthAddress.toLowerCase();
        const connectedWallet = rkAddress.toLowerCase();

        if (sessionWallet === connectedWallet) {
          // Already authenticated with matching wallet
          // Load user data if not already loaded
          if (!backendUser) {
            try {
              const res = await fetch(`/api/users?userId=${authUser.id}`, {
                credentials: "include",
              });
              const userData = await res.json();
              if (userData?.success && userData.user) {
                setBackendUser(userData.user);
              }
            } catch (e) {
              console.warn("Failed to load user data", e);
            }
          }
          return;
        } else {
          // Different wallet connected - reset attempt flag for re-authentication
          setHasAttemptedSIWE(false);
        }
      }

      // Only trigger SIWE once per wallet connection
      if (hasAttemptedSIWE) {
        return;
      }

      // Not authenticated or different wallet - trigger SIWE
      try {
        setIsLoadingUser(true);
        setHasAttemptedSIWE(true);

        const result = await siweSignIn();

        if (result.success) {
          
          // Update session state
          setSession(result.session);
          setAuthUser(result.user);
          
          // Load user data
          try {
            const res = await fetch(`/api/users?userId=${result.user.id}`, {
              credentials: "include",
            });
            const userData = await res.json();
            if (userData?.success && userData.user) {
              setBackendUser(userData.user);
            }
          } catch (e) {
            console.warn("Failed to load user data", e);
          }
        } else {
          console.error("❌ SIWE authentication failed:", result.error);
          // Don't show alert for user rejection
          if (!result.error?.includes('rejected') && !result.error?.includes('denied')) {
            console.warn("SIWE authentication failed, but continuing without session");
          }
        }
        
      } catch (error) {
        console.error("SIWE authentication error:", error);
      } finally {
        setIsLoadingUser(false);
      }
    };

    handleWalletAuth();
  }, [isConnected, rkAddress, session, authUser, backendUser, siweSignIn, hasAttemptedSIWE, isSessionLoading]);

  // Fetch deposit addresses from API
  useEffect(() => {
    const fetchDepositAddresses = async () => {
      try {
        const res = await fetch("/api/deposit-addresses/");
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.addresses) {
            const addressMap = {};
            data.addresses.forEach((addr) => {
              addressMap[addr.token] = addr.address;
            });
            setDepositAddresses(addressMap);
          }
        }
      } catch (error) {
        console.error("Failed to fetch deposit addresses:", error);
        // Keep using env fallback addresses
      }
    };
    fetchDepositAddresses();
  }, []);


  useEffect(() => {
    const fetchCryptoData = async () => {
      try {
        const response = await fetch(
          "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1&sparkline=true"
        );
        if (!response.ok) throw new Error(`Market data returned ${response.status}`);
        const data = await response.json();
        const formatted = data.map((coin) => ({
          id: coin.id,
          symbol: coin.symbol.toUpperCase(),
          name: coin.name,
          price: coin.current_price,
          priceChange: coin.price_change_percentage_24h,
          sparkline: coin.sparkline_in_7d?.price,
          volume: coin.total_volume,
          image: coin.image,
        }));
        setCryptoData(formatted);
      } catch (error) {
        console.error("Failed to fetch crypto data:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchCryptoData();
  }, []);

  // Price fetching and USD conversion
  const fetchAndUpdatePrices = async () => {
    try {
      const response = await fetch("/api/prices");
      const data = await response.json();
      if (data.success) {
        setPrices(data.prices);
        setLastPriceUpdate(data.timestamp);
        const newUsd = {};
        let total = 0;
        Object.keys(balances).forEach((token) => {
          if (data.prices[token]) {
            const usdValue =
              parseFloat(balances[token]) * data.prices[token].usd;
            newUsd[token] = usdValue;
            total += usdValue;
          }
        });
        newUsd.total = total;
        setUsdBalances(newUsd);
      }
    } catch (error) {
      console.error("Failed to fetch prices:", error);
    }
  };

  useEffect(() => {
    const priceInterval = setInterval(fetchAndUpdatePrices, 300000);
    return () => clearInterval(priceInterval);
  }, [balances]);

  // Wallet balances
  useEffect(() => {
    const fetchBalances = async () => {
      if (!rkAddress) return;
      try {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        if (!provider) return;
        if (!ethers.isAddress(rkAddress)) {
          console.error("Invalid wallet address:", rkAddress);
          return;
        }

        const ethBalance = await provider.getBalance(rkAddress);
        const ethBalanceFormatted = ethers.formatEther(ethBalance);
        let btcBalance = "0.00000000";
        try {
          btcBalance = "0.00000000";
        } catch (btcError) {
          console.warn("Error fetching BTC balance:", btcError);
        }

        let usdtBalance = "0.00";
        let usdcBalance = "0.00";
        try {
          if (ethers.isAddress(rkAddress)) {
            usdtBalance = (
              await getUSDTBalance(rkAddress, provider)
            ).toFixed(2);
          }
        } catch (error) {
          console.warn("Error fetching USDT balance:", error);
        }

        try {
          if (ethers.isAddress(rkAddress)) {
            usdcBalance = (
              await getUSDCBalance(rkAddress, provider)
            ).toFixed(2);
          }
        } catch (error) {
          console.warn("Error fetching USDC balance:", error);
        }

        setBalances({
          ETH: parseFloat(ethBalanceFormatted).toFixed(4),
          BTC: btcBalance,
          USDT: usdtBalance,
          USDC: usdcBalance,
        });
      } catch (error) {
        console.error("Failed to fetch balances:", error);
      }
    };
    fetchBalances();
  }, [rkAddress]);

  const getReceivingAddress = (token) => {
    return depositAddresses[token] || depositAddresses.ETH || "";
  };

  const getNetworkName = (token) => {
    const networkMap = {
      BTC: "Bitcoin Network",
      ETH: "Ethereum Mainnet",
      BNB: "BSC (Binance Smart Chain)",
      SOL: "Solana Network",
      USDT: "Ethereum Mainnet",
      USDC: "Ethereum Mainnet",
    };
    return networkMap[token] || "Unknown Network";
  };

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      alert("Address copied to clipboard!");
    } catch (err) {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      alert("Address copied to clipboard!");
    }
  };

  const generateQRCode = async (address) => {
    try {
      const qrDataUrl = await QRCode.toDataURL(address, {
        width: 200,
        margin: 2,
        color: { dark: "#000000", light: "#FFFFFF" },
      });
      setQrCodeDataUrl(qrDataUrl);
    } catch (error) {
      console.error("Error generating QR code:", error);
    }
  };

  const generateUserId = () => {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "0123456789";
    let result = "";
    for (let i = 0; i < 3; i++)
      result += letters.charAt(Math.floor(Math.random() * letters.length));
    for (let i = 0; i < 3; i++)
      result += numbers.charAt(Math.floor(Math.random() * numbers.length));
    return result;
  };

  const generateUserIdFromAddress = (address) => {
    if (!address) return generateUserId();
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "0123456789";
    let result = "";
    for (let i = 0; i < 3; i++) {
      const charCode = address.charCodeAt(i + 2) || 0;
      result += letters[charCode % letters.length];
    }
    for (let i = 0; i < 3; i++) {
      const charCode = address.charCodeAt(i + 5) || 0;
      result += numbers[charCode % numbers.length];
    }
    return result;
  };

  const handleProofSubmission = async () => {
    if (!transactionHash || !transactionScreenshot) {
      alert("Please provide both transaction hash and screenshot");
      return;
    }
    setIsProcessing(true);
    try {
      const proofData = {
        userId,
        rkAddress,
        token: selectedToken,
        transactionHash: transactionHash.slice(-6),
        screenshot: transactionScreenshot,
        timestamp: new Date().toISOString(),
      };
      createDeposit(
        userId,
        rkAddress,
        selectedToken,
        depositAmount,
        transactionHash,
        transactionScreenshot
      );
      alert("Proof submitted successfully! Admin will review your deposit.");
      setShowProofModal(false);
      setTransactionHash("");
      setTransactionScreenshot(null);
    } catch (error) {
      console.error("Error submitting proof:", error);
      alert("Error submitting proof. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (
      file &&
      file.type &&
      typeof file.type === "string" &&
      file.type.startsWith("image/")
    ) {
      setTransactionScreenshot(file);
    } else {
      alert("Please select a valid image file");
    }
  };

  const handleDeposit = async () => {
    if (!rkAddress) {
      alert("Please connect your wallet first.");
      return;
    }
    if (!depositAmount || parseFloat(depositAmount) <= 0) {
      alert("Please enter a valid amount.");
      return;
    }
    setIsProcessing(true);
    try {
      if (selectedToken === "ETH") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        const amountInWei = ethers.parseEther(depositAmount);
        const tx = { to: rkAddress, value: amountInWei };
        const transaction = await signer.sendTransaction(tx);
        await transaction.wait();
        alert(`ETH deposit successful! Transaction hash: ${transaction.hash}`);
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "ETH",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: transaction.hash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "ETH",
          "deposit",
          depositAmount,
          transaction.hash
        );
        if (provider) {
          const newEthBalance = await provider.getBalance(rkAddress);
          const ethBalanceFormatted = ethers.formatEther(newEthBalance);
          setBalances((prev) => ({
            ...prev,
            ETH: parseFloat(ethBalanceFormatted).toFixed(4),
          }));
        }
      } else if (selectedToken === "BTC") {
        const depositAddress = depositAddresses.BTC;
        alert(
          `BTC deposit initiated!\n\nAmount: ${depositAmount} BTC\nTo: ${depositAddress}\n\nNote: Real BTC transactions require private key access. This is a demo.`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "BTC",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: null,
              status: "pending",
            }),
          });
        } catch {}
        setTimeout(async () => {
          try {
            const newBtcBalance = await getBitcoinBalance(depositAddress);
            setBalances((prev) => ({ ...prev, BTC: newBtcBalance.toFixed(8) }));
          } catch {}
        }, 5000);
      } else if (selectedToken === "USDT") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        if (!provider) throw new Error("Provider not available");
        const currentBalance = await getUSDTBalance(rkAddress, provider);
        if (parseFloat(depositAmount) > currentBalance)
          throw new Error(
            `Insufficient USDT balance. Available: ${currentBalance} USDT`
          );
        const depositAddress = depositAddresses.USDT;
        const result = await transferUSDT(
          rkAddress,
          depositAddress,
          depositAmount,
          signer
        );
        alert(
          `USDT deposit successful!\n\nAmount: ${depositAmount} USDT\nTransaction Hash: ${result.txHash}`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "USDT",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: result.txHash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "USDT",
          "deposit",
          depositAmount,
          result.txHash
        );
        const newBalance = await getUSDTBalance(rkAddress, provider);
        setBalances((prev) => ({ ...prev, USDT: newBalance.toFixed(2) }));
      } else if (selectedToken === "USDC") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        if (!provider) throw new Error("Provider not available");
        const currentBalance = await getUSDCBalance(rkAddress, provider);
        if (parseFloat(depositAmount) > currentBalance)
          throw new Error(
            `Insufficient USDC balance. Available: ${currentBalance} USDC`
          );
        const depositAddress = depositAddresses.USDC;
        const result = await transferUSDC(
          rkAddress,
          depositAddress,
          depositAmount,
          signer
        );
        alert(
          `USDC deposit successful!\n\nAmount: ${depositAmount} USDC\nTransaction Hash: ${result.txHash}`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "USDC",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: result.txHash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "USDC",
          "deposit",
          depositAmount,
          result.txHash
        );
        const newBalance = await getUSDCBalance(rkAddress, provider);
        setBalances((prev) => ({ ...prev, USDC: newBalance.toFixed(2) }));
      }
      setShowDepositModal(false);
      setDepositAmount("");
    } catch (error) {
      console.error("Deposit failed:", error);
      alert(`Deposit failed: ${error.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawAmount || parseFloat(withdrawAmount) <= 0) {
      alert("Please enter a valid amount.");
      return;
    }
    if (!withdrawToAddress || withdrawToAddress.trim() === "") {
      alert("Please enter a destination address.");
      return;
    }
    // Check against backend USD balance (from wallet or auth session)
    const currentBalance = backendUser?.balance || authUser?.balance || 0;
    if (currentBalance <= 0) {
      alert("You don't have any balance to withdraw. Please deposit funds first.");
      return;
    }
    if (parseFloat(withdrawAmount) > currentBalance) {
      alert(`Insufficient balance for withdrawal. Available: $${currentBalance.toFixed(2)} USD`);
      return;
    }
    setIsProcessing(true);
    try {
      // Get current user (from backend or auth session)
      const currentUser = backendUser || authUser;
      
      // Check if user is loaded
      if (!currentUser) {
        throw new Error("Please connect your wallet or sign in first");
      }

      // Create withdrawal request (USD-based simulator)
      const result = await createWithdrawal(
        currentUser.id,
        currentUser.ethereumAddress || rkAddress || "simulator",
        selectedToken,
        withdrawAmount,
        withdrawToAddress.trim(),
        "simulator"
      );

      if (result.success) {
        alert(
          `✅ Withdrawal request submitted successfully!\n\n` +
          `Amount: $${withdrawAmount} USD\n` +
          `Token: ${selectedToken}\n` +
          `To: ${withdrawToAddress.trim()}\n\n` +
          `Your request will be reviewed by an admin.`
        );
        setShowWithdrawModal(false);
        setWithdrawAmount("");
        setWithdrawToAddress("");
      } else {
        throw new Error(result.error || "Withdrawal request failed");
      }
    } catch (error) {
      console.error("Withdrawal error:", error);
      alert(`❌ Withdrawal failed: ${error.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const formatVolume = (volume) => {
    if (!Number.isFinite(volume)) return "—";
    if (volume >= 1e9) return `$${(volume / 1e9).toFixed(1)}B`;
    if (volume >= 1e6) return `$${(volume / 1e6).toFixed(1)}M`;
    if (volume >= 1e3) return `$${(volume / 1e3).toFixed(1)}K`;
    return `$${volume.toFixed(0)}`;
  };

  const formatPrice = (price) => {
    if (!Number.isFinite(price)) return "—";
    if (price >= 1000)
      return `$${price.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    if (price >= 1) return `$${price.toFixed(2)}`;
    if (price >= 0.01) return `$${price.toFixed(4)}`;
    return `$${price.toFixed(6)}`;
  };

  const formatPriceChange = (change) => {
    if (!Number.isFinite(change)) return "—";
    const sign = change >= 0 ? "+" : "";
    return `${sign}${change.toFixed(2)}%`;
  };

  const getCurrentBalance = () => balances[selectedToken] || "0.0000";

  const query = assetQuery.trim().toLowerCase();
  const visibleAssets = cryptoData.filter(({ name, symbol }) =>
    `${name} ${symbol}`.toLowerCase().includes(query)
  );

  if (!isConnected || !rkAddress) {
    return (
      <main className={styles.container}>
        <div className={styles.walletGate}>
          <div className={styles.walletGateContent}>
            <div className={styles.walletGateTitle}>
              <h1>Connect your wallet to view your portfolio</h1>
              <p>
                <a href="/">Go to landing</a> to connect.
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Display auth error - combine local and SIWE errors
  const displayError = authError || siweError;
  const displayId = ethers.id(rkAddress.toLowerCase()).slice(2, 10).toUpperCase();
  const profileName = backendUser?.username || authUser?.username ||
    backendUser?.name || authUser?.name || "Your portfolio";
  const portfolioValue = [backendUser?.balance, authUser?.balance, usdBalances.total]
    .find(Number.isFinite) ?? 0;

  return (
    <main className={dashboard.page}>
      {/* Error Banner for Mobile Connection Issues */}
      {displayError && (
        <div className={styles.errorBanner}>
          <span>{displayError}</span>
          <button
            className={styles.dismissError}
            onClick={() => setAuthError(null)}
          >
            Dismiss
          </button>
        </div>
      )}
      <header className={dashboard.profile}>
        <div>
          <p>Welcome back</p>
          <h1>{profileName}</h1>
        </div>
        <span className={dashboard.identity}>ID {displayId}</span>
      </header>

      <section className={dashboard.balanceCard} aria-labelledby="balance-heading">
        <div className={dashboard.balanceContent}>
          <div className={dashboard.currency}><span aria-hidden="true">$</span> USD</div>
          <h2 id="balance-heading">Total portfolio balance</h2>
          <p className={dashboard.balanceValue}>
            {portfolioValue.toLocaleString("en-US", { style: "currency", currency: "USD" })}
          </p>
          {lastPriceUpdate && (
            <p className={dashboard.updated}>
              Prices updated {new Date(lastPriceUpdate).toLocaleTimeString()}
            </p>
          )}
        </div>

        <div className={dashboard.actions}>
          <button
            onClick={() => {
              setShowDepositModal(true);
              generateQRCode(getReceivingAddress(selectedToken));
            }}
          >
            <span aria-hidden="true">↓</span> Deposit
          </button>
        </div>
      </section>

      {showDepositModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowDepositModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Deposit Funds</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowDepositModal(false)}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Token</label>
                <select
                  value={selectedToken}
                  onChange={(e) => {
                    setSelectedToken(e.target.value);
                    generateQRCode(getReceivingAddress(e.target.value));
                  }}
                  disabled={isProcessing}
                  className={styles.modalSelect}
                >
                  <option value="ETH">Ethereum (ETH)</option>
                  <option value="BTC">Bitcoin (BTC)</option>
                  <option value="BNB">Binance Coin (BNB)</option>
                  <option value="SOL">Solana (SOL)</option>
                  <option value="USDT">Tether (USDT)</option>
                  <option value="USDC">USD Coin (USDC)</option>
                </select>
              </div>
              <div className={styles.modalInfo}>
                <p>
                  Current Balance: $
                  {typeof backendUser?.balance === "number"
                    ? backendUser.balance.toFixed(2)
                    : "0.00"}{" "}
                  USD
                </p>
                <p>
                  Network: {getNetworkName(selectedToken)}
                </p>
                <div className={styles.receivingAddress}>
                  <label>Receiving Address:</label>
                  <div className={styles.addressDisplay}>
                    <code>{getReceivingAddress(selectedToken)}</code>
                    <button
                      className={styles.copyButton}
                      onClick={() =>
                        copyToClipboard(getReceivingAddress(selectedToken))
                      }
                      title="Copy address"
                    >
                      📋
                    </button>
                  </div>
                  {qrCodeDataUrl && (
                    <div className={styles.qrCodeContainer}>
                      <img
                        src={qrCodeDataUrl}
                        alt="QR Code"
                        className={styles.qrCode}
                      />
                      <p>Scan QR code to get the address</p>
                    </div>
                  )}
                  <p className={styles.addressNote}>
                    Send {selectedToken} to this address to complete your
                    deposit
                  </p>
                </div>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => setShowDepositModal(false)}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={() => {
                  setShowDepositModal(false);
                  setShowProofModal(true);
                }}
                disabled={isProcessing}
              >
                Submit Proof
              </button>
            </div>
          </div>
        </div>
      )}

      {showProofModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowProofModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Submit Transaction Proof</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowProofModal(false)}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Transaction Hash (Last 6 digits)</label>
                <input
                  type="text"
                  value={transactionHash}
                  onChange={(e) => setTransactionHash(e.target.value)}
                  placeholder="Enter last 6 digits of transaction hash"
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
              </div>
              <div className={styles.inputGroup}>
                <label>Transaction Screenshot</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
                {transactionScreenshot && (
                  <p className={styles.fileSelected}>
                    File selected: {transactionScreenshot.name}
                  </p>
                )}
              </div>
              <div className={styles.modalInfo}>
                <p>
                  <strong>User ID:</strong> {userId}
                </p>
                <p>
                  <strong>Token:</strong> {selectedToken}
                </p>
                <p>
                  <strong>Wallet Address:</strong> {rkAddress}
                </p>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => setShowProofModal(false)}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={handleProofSubmission}
                disabled={
                  isProcessing || !transactionHash || !transactionScreenshot
                }
              >
                {isProcessing ? "Submitting..." : "Submit Proof"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showWithdrawModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowWithdrawModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Withdraw Funds</h3>
              <button
                className={styles.modalClose}
                onClick={() => {
                  setShowWithdrawModal(false);
                  setWithdrawToAddress("");
                }}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Amount (USD)</label>
                <input
                  type="number"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="0.00"
                  step="0.01"
                  min="0"
                  max={backendUser?.balance || 0}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
              </div>
              <div className={styles.inputGroup}>
                <label>Token</label>
                <select
                  value={selectedToken}
                  onChange={(e) => setSelectedToken(e.target.value)}
                  disabled={isProcessing}
                  className={styles.modalSelect}
                >
                  <option value="ETH">Ethereum (ETH)</option>
                  <option value="BTC">Bitcoin (BTC)</option>
                  <option value="BNB">Binance Coin (BNB)</option>
                  <option value="SOL">Solana (SOL)</option>
                  <option value="USDT">Tether (USDT)</option>
                  <option value="USDC">USD Coin (USDC)</option>
                </select>
              </div>
              <div className={styles.inputGroup}>
                <label>Destination Address</label>
                <input
                  type="text"
                  value={withdrawToAddress}
                  onChange={(e) => setWithdrawToAddress(e.target.value)}
                  placeholder={selectedToken === "BTC" ? "bc1..." : "0x..."}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
                <small className={styles.inputHelp}>
                  Paste the {selectedToken} address you want to withdraw to
                </small>
              </div>
              <div className={styles.modalInfo}>
                <p>
                  Available Balance: $
                  {typeof backendUser?.balance === "number"
                    ? backendUser.balance.toFixed(2)
                    : "0.00"}{" "}
                  USD
                </p>
                <p>
                  Network: {getNetworkName(selectedToken)}
                </p>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => {
                  setShowWithdrawModal(false);
                  setWithdrawToAddress("");
                }}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={handleWithdraw}
                disabled={
                  isProcessing ||
                  !withdrawAmount ||
                  parseFloat(withdrawAmount) <= 0 ||
                  parseFloat(withdrawAmount) >
                    (backendUser?.balance || authUser?.balance || 0) ||
                  !withdrawToAddress.trim()
                }
              >
                {isProcessing ? "Processing..." : "Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}

      <section className={dashboard.assets} aria-labelledby="assets-heading">
        <div className={dashboard.assetsHeader}>
          <div>
            <h2 id="assets-heading">All assets</h2>
            <p>Top cryptocurrencies by market cap</p>
          </div>
          <div className={dashboard.controls}>
            <input
              type="search"
              aria-label="Search assets"
              placeholder="Search assets"
              value={assetQuery}
              onChange={(event) => setAssetQuery(event.target.value)}
            />
            <button onClick={() => window.location.reload()}>Refresh</button>
          </div>
        </div>
        <div className={dashboard.tablePanel}>
          <table className={dashboard.table}>
            <caption className={dashboard.srOnly}>Cryptocurrency market prices and trends</caption>
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Price (USD)</th>
                <th scope="col">24h change</th>
                <th scope="col" className={dashboard.volume}>24h volume</th>
                <th scope="col" className={dashboard.trend}>7d trend</th>
                <th scope="col"><span className={dashboard.srOnly}>Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visibleAssets.map((coin) => (
                <tr key={coin.id}>
                  <th scope="row">
                    <div className={dashboard.asset}>
                      {coin.image && <img src={coin.image} alt="" width="32" height="32" />}
                      <div><strong>{coin.name}</strong><span>{coin.symbol}</span></div>
                    </div>
                  </th>
                  <td>{formatPrice(coin.price)}</td>
                  <td className={Number.isFinite(coin.priceChange)
                    ? (coin.priceChange >= 0 ? dashboard.up : dashboard.down)
                    : undefined}>
                    {formatPriceChange(coin.priceChange)}
                  </td>
                  <td className={dashboard.volume}>{formatVolume(coin.volume)}</td>
                  <td className={dashboard.trend}><AssetTrend prices={coin.sparkline} /></td>
                  <td>
                    <button
                      className={dashboard.trade}
                      aria-label={`Trade ${coin.symbol}`}
                      onClick={() => router.push(`/trade?symbol=${coin.symbol}`)}
                    >
                      Trade <span aria-hidden="true">↗</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibleAssets.length === 0 && (
            <p className={dashboard.empty} role="status">
              {isLoading ? "Loading market data…" : cryptoData.length === 0
                ? "Market data is temporarily unavailable." : "No assets match your search."}
            </p>
          )}
        </div>
      </section>
      <nav className={dashboard.shortcuts} aria-label="Portfolio shortcuts">
        <button
          type="button"
          aria-label="Withdraw"
          title="Withdraw"
          onClick={() => setShowWithdrawModal(true)}
          disabled={(!backendUser && !authUser) || ((backendUser?.balance || authUser?.balance || 0) <= 0)}
        >
          <ShortcutIcon path="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
        </button>
        <a href="/market" aria-label="Market analysis" title="Market analysis">
          <ShortcutIcon path="M3 4v16h18M7 15l4-4 4 2 5-6m-4 0h4v4" />
        </a>
        <a href="/ai-trading" aria-label="AI trading" title="AI trading">
          <ShortcutIcon path="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z" />
        </a>
      </nav>
    </main>
  );
}

function ShortcutIcon({ path }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d={path} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AssetTrend({ prices }) {
  const values = Array.isArray(prices) ? prices.filter(Number.isFinite) : [];
  if (values.length < 2) return "—";

  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const last = values[values.length - 1];
  const points = values.map((value, index) => {
    const x = index * 78 / (values.length - 1) + 1;
    const y = range === 0 ? 13 : 24 - (value - min) * 22 / range;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");

  return (
    <svg
      viewBox="0 0 80 26"
      role="img"
      aria-label="Seven-day price trend"
      className={last >= values[0] ? dashboard.up : dashboard.down}
    >
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
