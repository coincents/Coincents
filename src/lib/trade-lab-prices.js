export const DEMO_ASSETS = { BTC: 6_500_000, ETH: 200_000, SOL: 15_000 };

export function demoPrice(timestamp, asset = "ETH") {
  const base = DEMO_ASSETS[asset];
  const tick = Math.floor(timestamp / 1000) + (asset === "ETH" ? 0 : base % 97);
  return Math.round(base + base * .007 * Math.sin(tick / 7) + base * .003 * Math.sin(tick / 2.3));
}
