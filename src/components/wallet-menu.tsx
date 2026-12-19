"use client";
import { ArrowSquareOut, CaretDown, Check, Copy, Gear, SignOut, Wallet } from "@phosphor-icons/react";
import { WalletCoinbase, WalletMetamask, WalletOkx, WalletPhantom, WalletRabby, WalletRainbow, WalletTrust, WalletZerion } from "@web3icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { SWAP_CHAINS, chainFor, formatUnits } from "@/domain/uniswap";
import { isPreviewWallet, useApp } from "./provider";
import { AssetIcon, NetworkIcon } from "./ui";
import { refPrice, useWalletBalances } from "./use-wallet-balances";

/**
 * Top-bar wallet button for a connected wallet: which wallet it is, its address, and a dropdown with the balances
 * on the current network, Manage wallets and Disconnect.
 */

type Brand = { name: string; Icon: ComponentType<{ size?: number; variant?: "branded" | "mono" | "background" }> | null };
type InjectedFlags = Record<string, unknown>;

/** Which browser wallet injected the provider. Others pretend to be MetaMask, so MetaMask is checked last. */
function walletBrand(address: string): Brand {
  if (isPreviewWallet(address)) return { name: "Preview wallet", Icon: null };
  const eth = (typeof window !== "undefined" ? (window.ethereum as unknown as InjectedFlags | undefined) : undefined) ?? {};
  if (eth.isRabby) return { name: "Rabby", Icon: WalletRabby };
  if (eth.isCoinbaseWallet) return { name: "Coinbase Wallet", Icon: WalletCoinbase };
  if (eth.isOkxWallet || eth.isOKExWallet) return { name: "OKX Wallet", Icon: WalletOkx };
  if (eth.isTrust || eth.isTrustWallet) return { name: "Trust Wallet", Icon: WalletTrust };
  if (eth.isRainbow) return { name: "Rainbow", Icon: WalletRainbow };
  if (eth.isZerion) return { name: "Zerion", Icon: WalletZerion };
  if (eth.isPhantom) return { name: "Phantom", Icon: WalletPhantom };
  if (eth.isMetaMask) return { name: "MetaMask", Icon: WalletMetamask };
  return { name: "Browser wallet", Icon: null };
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function WalletMenu({ network }: { network: string }) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [brand, setBrand] = useState<Brand>({ name: "Wallet", Icon: null });
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const preview = isPreviewWallet(app.wallet);
  // The preview wallet trades on Base here; a browser wallet shows the network it's on.
  const chain = preview ? SWAP_CHAINS.find((c) => c.id === 8453) : chainFor(app.walletChain);
  const { balances, loading } = useWalletBalances(open ? chain : undefined);

  useEffect(() => setBrand(walletBrand(app.wallet)), [app.wallet]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector<HTMLButtonElement>(".wallet-button")?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const rows = chain
    ? chain.tokens
        .map((t) => {
          const units = Number(formatUnits(balances[t.symbol] ?? 0n, t.decimals, t.decimals).replace(/,/g, ""));
          const price = refPrice(t.symbol);
          return { symbol: t.symbol, name: t.name, units, value: price === null ? null : units * price };
        })
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    : [];
  const held = rows.filter((r) => r.units > 0);
  const total = held.reduce((s, r) => s + (r.value ?? 0), 0);

  async function copy() {
    try {
      await navigator.clipboard.writeText(app.wallet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      app.toast("Couldn't copy. Select the address and copy it instead.");
    }
  }

  const BrandIcon = brand.Icon;
  return (
    <div className="wallet-menu" ref={ref}>
      <button
        className="button wallet-button connected"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${brand.name} ${short(app.wallet)} on ${network}. Show wallet`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="wm-brand" aria-hidden="true">{BrandIcon ? <BrandIcon size={18} variant="branded" /> : <Wallet size={16} />}</span>
        <span className="mono">{short(app.wallet)}</span>
        <CaretDown size={13} className={open ? "wm-caret open" : "wm-caret"} aria-hidden="true" />
      </button>
      {open && (
        <div className="wm-panel" id={panelId} role="dialog" aria-label="Wallet">
          <div className="wm-head">
            <span className="wm-brand lg" aria-hidden="true">{BrandIcon ? <BrandIcon size={30} variant="branded" /> : <Wallet size={22} />}</span>
            <div>
              <strong>{brand.name}</strong>
              <span className="wm-address">
                <span className="mono" title={app.wallet}>{short(app.wallet)}</span>
                <button type="button" className="wm-icon" onClick={copy} aria-label={copied ? "Address copied" : "Copy address"} title="Copy address">
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
                {chain && !preview && (
                  <a className="wm-icon" href={`${chain.explorer}/address/${app.wallet}`} target="_blank" rel="noreferrer" aria-label={`View on ${chain.name} explorer`} title="View on explorer">
                    <ArrowSquareOut size={13} />
                  </a>
                )}
              </span>
            </div>
            <span className="wm-network"><NetworkIcon network={network} size={14} /> {network}</span>
          </div>

          <div className="wm-balances">
            <div className="wm-total">
              <small>{preview ? "Balance on Base · preview" : `Balance on ${chain?.name ?? network}`}</small>
              <strong>{loading ? "…" : chain ? usd(total) : "—"}</strong>
            </div>
            {!chain ? (
              <p className="wm-empty">Balances show on Ethereum, Arbitrum and Base. Switch your wallet to one of them.</p>
            ) : loading ? (
              <p className="wm-empty">Loading balances…</p>
            ) : held.length ? (
              <ul>
                {held.map((r) => (
                  <li key={r.symbol}>
                    <AssetIcon symbol={r.symbol} size={24} />
                    <span className="wm-token"><strong>{r.symbol}</strong><small>{r.name}</small></span>
                    <span className="wm-amount">
                      <strong className="mono">{r.units.toLocaleString("en-US", { maximumFractionDigits: r.units < 1 ? 6 : 4 })}</strong>
                      <small>{r.value === null ? "—" : usd(r.value)}</small>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="wm-empty">No tokens on {chain.name} yet.</p>
            )}
            {chain && <p className="wm-note">{preview ? "Simulated balances for the preview wallet." : "USD values use reference prices."}</p>}
          </div>

          <div className="wm-actions">
            <Link href="/app/settings/wallet" className="button" onClick={() => setOpen(false)}><Gear size={15} /> Manage wallets</Link>
            <button type="button" className="button" onClick={() => { setOpen(false); app.disconnect(); app.toast("Wallet disconnected"); }}><SignOut size={15} /> Disconnect</button>
          </div>
        </div>
      )}
    </div>
  );
}
