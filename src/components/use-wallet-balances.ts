"use client";
import { useCallback, useEffect, useState } from "react";
import { EMPTY_PREVIEW_WALLET } from "@/domain/preview-scenarios";
import { tokenPrice } from "@/domain/trading";
import { chainFor, encodeBalanceOf, parseUnits, type SwapChain } from "@/domain/uniswap";
import { isPreviewWallet, useApp } from "./provider";

/**
 * The connected wallet's token balances on one network, shared by the swap, TWAP and bridge cards and the wallet
 * menu. A browser wallet is read on-chain (only on the network it's connected to); the preview wallet uses
 * simulated balances saved in this browser, so preview trades carry over between screens.
 */

export function rpc<T = string>(method: string, params: unknown[] = []): Promise<T> {
  if (typeof window === "undefined" || !window.ethereum) return Promise.reject(new Error("No browser wallet found."));
  return window.ethereum.request({ method, params }) as Promise<T>;
}

/** Reference price for display, mapping wrapped tokens to their underlying. */
export function refPrice(symbol: string) {
  const s = symbol.toUpperCase();
  return tokenPrice(s === "WETH" ? "ETH" : s === "CBBTC" || s === "WBTC" ? "BTC" : s);
}

/** Preview wallet starting balances (simulated). */
const PREVIEW_BALANCES: Record<string, string> = { ETH: "2.45", WETH: "0", USDC: "8420.5", cbBTC: "0.12", USDT: "1250", WBTC: "0.05", LINK: "140", ARB: "900" };
const BALANCES_EVENT = "fm:preview-balances-changed";
const previewKey = (wallet: string, chain: SwapChain) => `fm:swap-preview:${wallet.toLowerCase()}:${chain.id}`;

export function previewBalances(wallet: string, chain: SwapChain): Record<string, bigint> {
  const empty = wallet === EMPTY_PREVIEW_WALLET;
  try {
    const raw = localStorage.getItem(previewKey(wallet, chain));
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, BigInt(v)]));
    }
  } catch {
    /* fall back to the starting balances */
  }
  return Object.fromEntries(chain.tokens.map((t) => [t.symbol, empty ? 0n : parseUnits(PREVIEW_BALANCES[t.symbol] ?? "0", t.decimals) ?? 0n]));
}

export function savePreviewBalances(wallet: string, chain: SwapChain, balances: Record<string, bigint>) {
  try {
    localStorage.setItem(previewKey(wallet, chain), JSON.stringify(Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, v.toString()]))));
  } catch {
    /* lasts for this visit */
  }
  window.dispatchEvent(new CustomEvent(BALANCES_EVENT, { detail: { chainId: chain.id } }));
}

export type WalletBalances = {
  balances: Record<string, bigint>;
  loading: boolean;
  /** False when a browser wallet is on another network, so this network's balances can't be read. */
  readable: boolean;
  reload: () => Promise<void>;
};

export function useWalletBalances(chain: SwapChain | undefined): WalletBalances {
  const app = useApp();
  const preview = Boolean(app.wallet) && isPreviewWallet(app.wallet);
  const onChain = chainFor(app.walletChain);
  const readable = Boolean(app.wallet && chain && (preview || onChain?.id === chain.id));
  const [balances, setBalances] = useState<Record<string, bigint>>({});
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!app.wallet || !chain || !readable) return setBalances({});
    if (preview) return setBalances(previewBalances(app.wallet, chain));
    setLoading(true);
    const entries = await Promise.all(
      chain.tokens.map(async (t) => {
        const raw = t.native
          ? await rpc("eth_getBalance", [app.wallet, "latest"]).catch(() => null)
          : await rpc("eth_call", [{ to: t.address, data: encodeBalanceOf(app.wallet) }, "latest"]).catch(() => null);
        return [t.symbol, raw && raw !== "0x" ? BigInt(raw) : 0n] as const;
      }),
    );
    setBalances(Object.fromEntries(entries));
    setLoading(false);
  }, [app.wallet, chain, readable, preview]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Another card (or tab) changed the preview balances: pick the change up.
  useEffect(() => {
    if (!preview || !chain) return;
    const sync = (e: Event) => {
      const id = (e as CustomEvent<{ chainId: number }>).detail?.chainId;
      if (id === undefined || id === chain.id) void reload();
    };
    const storage = (e: StorageEvent) => e.key?.startsWith("fm:swap-preview:") && void reload();
    window.addEventListener(BALANCES_EVENT, sync);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(BALANCES_EVENT, sync);
      window.removeEventListener("storage", storage);
    };
  }, [preview, chain, reload]);

  return { balances, loading, readable, reload };
}
