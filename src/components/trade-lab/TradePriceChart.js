"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { demoPrice } from "@/lib/trade-lab-prices";
import styles from "./TradeLab.module.css";

const WINDOW_MS = 120_000;
const formatPrice = (value) => (value / 100).toLocaleString("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatTime = (timestamp) => new Date(timestamp).toLocaleTimeString([], {
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

export default function TradePriceChart({ asset, now, price, trades }) {
  const canvas = useRef(null);
  const [width, setWidth] = useState(0);
  const start = now - WINDOW_MS;
  const { entries, latest } = useMemo(() => {
    const matching = trades.filter((trade) => (trade.asset ?? "ETH") === asset);
    return {
      latest: matching[0],
      entries: matching.filter((trade) => trade.openedAt >= start && trade.openedAt <= now),
    };
  }, [asset, now, start, trades]);

  useEffect(() => {
    const element = canvas.current;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    const element = canvas.current;
    const context = element.getContext("2d");
    if (!context) return;

    const height = element.clientHeight;
    const density = window.devicePixelRatio || 1;
    element.width = Math.round(width * density);
    element.height = Math.round(height * density);
    context.scale(density, density);
    const theme = getComputedStyle(element);
    const line = theme.getPropertyValue("--site-line").trim();
    const muted = theme.getPropertyValue("--site-muted").trim();
    const accent = theme.getPropertyValue("--site-accent").trim();
    const foreground = theme.getPropertyValue("--foreground").trim();
    const left = 7;
    const right = width - (width < 400 ? 63 : 80);
    const top = 12;
    const bottom = height - 24;
    if (right <= left || bottom <= top) return;

    const samples = Array.from({ length: 121 }, (_, index) => {
      const timestamp = start + index * 1000;
      return { timestamp, value: demoPrice(timestamp, asset) };
    });
    samples[samples.length - 1].value = price;
    const prices = [...samples.map(({ value }) => value), ...entries.map(({ openPrice }) => openPrice)];
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    const margin = Math.max(1, (high - low) * .08);
    const x = (timestamp) => left + (timestamp - start) / WINDOW_MS * (right - left);
    const y = (value) => bottom - (value - low + margin) / (high - low + 2 * margin) * (bottom - top);

    context.font = "11px system-ui";
    context.textBaseline = "middle";
    for (let index = 0; index < 4; index++) {
      const value = low - margin + (high - low + 2 * margin) * index / 3;
      const row = y(value);
      context.strokeStyle = line;
      context.beginPath();
      context.moveTo(left, row);
      context.lineTo(right, row);
      context.stroke();
      context.fillStyle = muted;
      context.fillText(formatPrice(value), right + 8, row);
    }

    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.beginPath();
    samples.forEach(({ timestamp, value }, index) => {
      if (index === 0) context.moveTo(x(timestamp), y(value));
      else context.lineTo(x(timestamp), y(value));
    });
    context.stroke();

    for (const trade of entries) {
      const column = x(trade.openedAt);
      const row = y(trade.openPrice);
      const direction = trade.direction === "UP" ? -1 : 1;
      context.fillStyle = trade.direction === "UP" ? foreground : "#ffaaa2";
      context.beginPath();
      context.moveTo(column, row + 7 * direction);
      context.lineTo(column - 5, row + 4 * -direction);
      context.lineTo(column + 5, row + 4 * -direction);
      context.closePath();
      context.fill();
    }

    context.fillStyle = accent;
    context.beginPath();
    context.arc(right, y(price), 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = muted;
    context.textAlign = "left";
    context.fillText("2 min ago", left, height - 7);
    context.textAlign = "right";
    context.fillText("Now", right, height - 7);
  }, [asset, entries, price, start, width]);

  return (
    <figure className={styles.priceChart}>
      <figcaption className={styles.stats}>
        <div>
          <h2>{asset} simulated price</h2>
          <strong>{formatPrice(price)}</strong>
        </div>
        {latest && <div>
          <p className={styles.label}>Last {latest.direction.toLowerCase()} entry</p>
          <span>{formatPrice(latest.openPrice)} · {formatTime(latest.openedAt)}</span>
        </div>}
      </figcaption>
      <canvas
        ref={canvas}
        className={styles.chartCanvas}
        role="img"
        aria-label={`Two-minute ${asset} simulated price chart. Current price ${formatPrice(price)}. ${entries.length} trade entries in view.`}
      />
      {entries.length > 0 && <p className={styles.label}>↑ Up entry · ↓ Down entry</p>}
    </figure>
  );
}
