"use client";
import { ArrowsDownUp, CaretDown, Check, CircleNotch, Info, Wallet } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BRIDGE_CHAINS, PREVIEW_BRIDGE_MAX_MS, bridgeChain, bridgePrice, bridgeQuotes, bridgeStatus, recipientError, type BridgeTransfer } from "@/domain/bridge";
import { formatEta } from "@/domain/route-quotes";
import { fmtUnits } from "@/domain/swap";
import { SWAP_CHAINS, chainFor, formatUnits, parseUnits, tokenOn } from "@/domain/uniswap";
import { isPreviewWallet, useApp } from "./provider";
import { RouteDetail, RouteList } from "./route-picker";
import { ConnectWalletButton } from "./sign-in-gate";
import { AsideState, SwapBanner } from "./swap-banner";
import { TokenSelect } from "./swap-pages";
import { NetworkIcon } from "./ui";
import { previewBalances, savePreviewBalances, useWalletBalances } from "./use-wallet-balances";

/**
 * Bridge: send a token from the wallet's network to another network, optionally arriving as a different token.
 * Quotes compare bridges by return and speed. The preview wallet runs simulated transfers with a step tracker;
 * live wallets see estimates only until a bridge provider is connected.
 */

const NOTE = "Bridge quotes are estimates from reference prices and each bridge's typical fees and times. Preview: transfers are simulated and nothing is sent on-chain.";
const transfersKey = (wallet: string) => `fm:bridge-transfers:${wallet.toLowerCase()}`;
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

function readTransfers(wallet: string): BridgeTransfer[] {
  try {
    const list = JSON.parse(localStorage.getItem(transfersKey(wallet)) || "[]") as BridgeTransfer[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function writeTransfers(wallet: string, list: BridgeTransfer[]) {
  try {
    localStorage.setItem(transfersKey(wallet), JSON.stringify(list.slice(0, 20)));
  } catch {
    /* lasts for this visit */
  }
}
/** Moves preview balance on a network the preview wallet holds balances on (Ethereum, Arbitrum, Base). */
function adjustPreview(wallet: string, chainId: number, symbol: string, units: number) {
  const chain = SWAP_CHAINS.find((c) => c.id === chainId);
  const token = chain && tokenOn(chain, symbol);
  if (!chain || !token || !units) return;
  const balances = previewBalances(wallet, chain);
  const delta = parseUnits(Math.abs(units).toFixed(token.decimals), token.decimals) ?? 0n;
  const cur = balances[symbol] ?? 0n;
  balances[symbol] = units > 0 ? cur + delta : cur > delta ? cur - delta : 0n;
  savePreviewBalances(wallet, chain, balances);
}

function ChainSelect({ label, value, options, onChange, disabled }: { label: string; value: number; options: number[]; onChange: (id: number) => void; disabled?: boolean }) {
  const chain = bridgeChain(value)!;
  return (
    <span className="sx-chain-pick">
      <NetworkIcon network={chain.name} size={20} />
      <strong>{chain.name}</strong>
      <CaretDown size={13} aria-hidden="true" />
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((id) => <option key={id} value={id}>{bridgeChain(id)!.name}</option>)}
      </select>
    </span>
  );
}

export function BridgeCard() {
  const app = useApp();
  const connected = Boolean(app.wallet);
  const preview = connected && isPreviewWallet(app.wallet);
  const walletChain = chainFor(app.walletChain);
  // Source networks are the ones the wallet can hold balances on here.
  const sources = SWAP_CHAINS.map((c) => c.id);
  const [fromChainId, setFromChainId] = useState<number>(preview ? 8453 : walletChain?.id ?? 8453);
  const [toChainId, setToChainId] = useState<number>(42161);
  const fromChain = bridgeChain(fromChainId)!;
  const toChain = bridgeChain(toChainId)!;
  const [fromToken, setFromToken] = useState("USDC");
  const [toToken, setToToken] = useState("USDC");
  const fromSym = fromChain.tokens.includes(fromToken) ? fromToken : fromChain.tokens[0];
  const toSym = toChain.tokens.includes(toToken) ? toToken : toChain.tokens.includes(fromSym) ? fromSym : toChain.tokens[0];
  const [amount, setAmount] = useState("");
  const [otherRecipient, setOtherRecipient] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [providerId, setProviderId] = useState<string | null>(null);
  const [routeOpen, setRouteOpen] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<BridgeTransfer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  const swapChain = SWAP_CHAINS.find((c) => c.id === fromChainId);
  const { balances, loading, readable } = useWalletBalances(swapChain);
  const token = swapChain ? tokenOn(swapChain, fromSym) : undefined;
  const balance = token ? Number(formatUnits(balances[fromSym] ?? 0n, token.decimals, token.decimals).replace(/,/g, "")) : 0;
  const amountIn = Number(amount) > 0 ? Number(amount) : 0;
  const priceIn = bridgePrice(fromSym);
  const quotes = useMemo(() => bridgeQuotes({ fromChainId, toChainId, fromToken: fromSym, toToken: toSym, amountIn }), [fromChainId, toChainId, fromSym, toSym, amountIn]);
  const quote = quotes.find((q) => q.id === providerId) ?? quotes[0] ?? null;
  // A Solana destination always needs a Solana address; the connected EVM wallet can't receive there.
  const needsAddress = otherRecipient || toChain.kind === "solana";
  const to = needsAddress ? recipient.trim() : app.wallet;
  const addressError = needsAddress && recipient ? recipientError(toChain, recipient) : null;
  const insufficient = connected && readable && amountIn > balance + 1e-12;
  const sameChain = fromChainId === toChainId;
  const liveOtherNetwork = connected && !preview && !readable;

  useEffect(() => setTransfers(connected ? readTransfers(app.wallet) : []), [connected, app.wallet]);
  // Preview transfers finish on their simulated schedule; the received amount lands in the wallet.
  const tick = useCallback(() => {
    const t = Date.now();
    setNow(t);
    if (!preview) return;
    const list = readTransfers(app.wallet);
    let changed = false;
    const next = list.map((x) => {
      if (x.credited || bridgeStatus(x, t) !== "received") return x;
      changed = true;
      if (x.recipient.toLowerCase() === app.wallet.toLowerCase()) adjustPreview(app.wallet, x.toChainId, x.toToken, x.amountOut);
      return { ...x, credited: true };
    });
    if (changed) writeTransfers(app.wallet, next);
    setTransfers(next);
  }, [preview, app.wallet]);
  useEffect(() => {
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [tick]);

  const cta = !connected
    ? null
    : sameChain
      ? "Choose two different networks"
      : !amountIn
        ? "Enter an amount"
        : insufficient
          ? `Insufficient ${fromSym}`
          : needsAddress && !recipient.trim()
            ? "Enter the receiving address"
            : addressError
              ? "Check the receiving address"
              : !quote
                ? "No bridge for this route"
                : busy
                  ? "Sending…"
                  : !preview
                    ? "Live bridging isn't connected yet"
                    : `Bridge to ${toChain.name}`;
  const canBridge = preview && !busy && !sameChain && amountIn > 0 && !insufficient && Boolean(quote) && !(needsAddress && (!recipient.trim() || addressError));

  function submit() {
    if (!canBridge || !quote) return;
    setBusy(true);
    window.setTimeout(() => {
      const created = Date.now();
      const transfer: BridgeTransfer = {
        id: `br-${created.toString(36)}`,
        fromChainId,
        toChainId,
        fromToken: fromSym,
        toToken: toSym,
        amountIn,
        amountOut: quote.amountOut,
        provider: quote.id,
        providerName: quote.name,
        recipient: to,
        createdAt: new Date(created).toISOString(),
        doneAt: new Date(created + Math.min((quote.etaSec ?? 30) * 1000, PREVIEW_BRIDGE_MAX_MS)).toISOString(),
      };
      adjustPreview(app.wallet, fromChainId, fromSym, -amountIn);
      const list = [transfer, ...readTransfers(app.wallet)];
      writeTransfers(app.wallet, list);
      setTransfers(list);
      setAmount("");
      setBusy(false);
      app.toast(`Sent ${fmtUnits(amountIn)} ${fromSym} from ${fromChain.name} via ${quote.name}. Track it below.`);
    }, 900);
  }
  function flip() {
    if (!sources.includes(toChainId)) return;
    setFromChainId(toChainId);
    setToChainId(fromChainId);
    setFromToken(toSym);
    setToToken(fromSym);
    setAmount("");
  }
  const openQuote = quotes.find((q) => q.id === routeOpen) ?? null;

  return (
    <>
      <div className="sx-grid">
        <div className="sx-main">
          <section className="swap-card" aria-label="Bridge">
            <div className="swap-card-top">
              <h2 className="swap-card-title">Bridge</h2>
            </div>
            <div className={`swap-box sell ${amountIn ? "focus" : ""} ${insufficient ? "invalid" : ""}`}>
              <div className="swap-box-top">
                <span className="sx-box-chain">From <ChainSelect label="From network" value={fromChainId} options={sources} onChange={(id) => { setFromChainId(id); if (id === toChainId) setToChainId(fromChainId); setProviderId(null); }} /></span>
                {connected && readable && (
                  <span className="swap-balance">
                    <Wallet size={14} aria-hidden="true" /> {loading ? "…" : fmtUnits(balance)} {fromSym}
                    <button type="button" onClick={() => setAmount(String(+balance.toFixed(6)))}>Max</button>
                  </span>
                )}
              </div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <input inputMode="decimal" aria-label={`Amount of ${fromSym} to send`} placeholder="0.0" autoComplete="off" value={amount} onChange={(e) => setAmount(cleanAmount(e.target.value))} />
                  <small>{amountIn && priceIn ? `≈ ${usd(amountIn * priceIn)}` : " "}</small>
                </div>
                <TokenSelect label="Token to send" value={fromSym} options={fromChain.tokens} onChange={(v) => { setFromToken(v); if (toChain.tokens.includes(v)) setToToken(v); setProviderId(null); }} />
              </div>
            </div>

            <button className="swap-flip" aria-label="Switch networks" onClick={flip} disabled={!sources.includes(toChainId)} title={sources.includes(toChainId) ? "Switch networks" : `Sending from ${toChain.name} isn't supported here`}>
              <ArrowsDownUp size={16} />
            </button>

            <div className="swap-box buy">
              <div className="swap-box-top">
                <span className="sx-box-chain">To <ChainSelect label="To network" value={toChainId} options={BRIDGE_CHAINS.map((c) => c.id).filter((id) => id !== fromChainId)} onChange={(id) => { setToChainId(id); setProviderId(null); }} /></span>
              </div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <output aria-live="polite" className={quote ? "" : "empty"}>{quote ? fmtUnits(quote.amountOut) : "0.0"}</output>
                  <small>{quote?.usdOut ? `≈ ${usd(quote.usdOut)} · estimated` : " "}</small>
                </div>
                <TokenSelect label="Token to receive" value={toSym} options={toChain.tokens} onChange={(v) => { setToToken(v); setProviderId(null); }} />
              </div>
            </div>

            <div className="sx-recipient">
              {toChain.kind === "solana" ? (
                <span>Send to a Solana address</span>
              ) : (
                <label className="sx-check">
                  <input type="checkbox" checked={otherRecipient} onChange={(e) => setOtherRecipient(e.target.checked)} /> Send to another address
                </label>
              )}
              {needsAddress ? (
                <>
                  <input className="sx-address" placeholder={toChain.kind === "solana" ? "Solana address" : "0x…"} value={recipient} onChange={(e) => setRecipient(e.target.value)} aria-label={`Receiving address on ${toChain.name}`} aria-invalid={Boolean(addressError)} spellCheck={false} autoComplete="off" />
                  {addressError && <p className="field-error">{addressError}</p>}
                </>
              ) : connected ? (
                <small className="muted">Arrives in your wallet {short(app.wallet)} on {toChain.name}.</small>
              ) : null}
            </div>

            {quote && (
              <dl className="swap-details">
                <div><dt>You receive (est.)</dt><dd>{fmtUnits(quote.amountOut)} {toSym}</dd></div>
                <div><dt>Bridge fees (est.)</dt><dd>{usd(quote.feeUsd ?? 0)}</dd></div>
                <div><dt>Network fee on {fromChain.name} (est.)</dt><dd>{usd(quote.networkFeeUsd ?? 0)}</dd></div>
                <div><dt>Time (est.)</dt><dd>{formatEta(quote.etaSec ?? 0)}</dd></div>
                <div><dt>Bridge</dt><dd><button type="button" className="rq-link" onClick={() => setRouteOpen(quote.id)}>{quote.name}</button></dd></div>
              </dl>
            )}
            {liveOtherNetwork && <p className="sx-live-note"><Info size={14} aria-hidden="true" /> Your wallet is on another network, so balances on {fromChain.name} can&apos;t be read here.</p>}
            {connected ? (
              <button className="swap-cta" disabled={!canBridge} onClick={submit}>{cta}</button>
            ) : (
              <div className="swap-connect"><ConnectWalletButton className="swap-cta" label="Connect wallet to bridge" /></div>
            )}
            {connected && !preview && amountIn > 0 && (
              <p className="sx-live-note"><Info size={14} aria-hidden="true" /> Live bridging needs a bridge provider connection, which isn&apos;t set up yet. Quotes here are estimates.</p>
            )}
          </section>

          <BridgeTransfers transfers={transfers} now={now} />
        </div>

        <aside className="sx-aside" aria-label="Bridges">
          {amountIn > 0 && !sameChain ? (
            quotes.length ? (
              <RouteList title="Bridges" quotes={quotes} selectedId={quote?.id ?? null} onSelect={setProviderId} to={toSym} onDetails={(q) => setRouteOpen(q.id)} limit={6} sortable rich />
            ) : (
              <AsideState title="No bridge for this route">Try another token, or send {fromSym} and receive it as USDC.</AsideState>
            )
          ) : (
            <SwapBanner kind="bridge" />
          )}
        </aside>
      </div>
      {openQuote && (
        <RouteDetail quote={openQuote} quotes={quotes} from={fromSym} to={toSym} amountIn={amountIn} slippage={null} selected={quote?.id === openQuote.id} onSelect={setProviderId} onClose={() => setRouteOpen(null)} footnote={NOTE} />
      )}
      <p className="swap-note"><Info size={14} aria-hidden="true" /> {preview ? NOTE : "Bridge quotes are estimates from reference prices. Live bridging isn't connected yet; use the preview wallet to try the flow."}</p>
    </>
  );
}

const STEPS: { id: "sent" | "bridging" | "received"; label: (t: BridgeTransfer) => string }[] = [
  { id: "sent", label: (t) => `Sent on ${bridgeChain(t.fromChainId)?.name}` },
  { id: "bridging", label: (t) => `Bridging via ${t.providerName}` },
  { id: "received", label: (t) => `Received on ${bridgeChain(t.toChainId)?.name}` },
];

function BridgeTransfers({ transfers, now }: { transfers: BridgeTransfer[]; now: number }) {
  if (!transfers.length) return null;
  return (
    <section className="sx-orders" aria-label="Your transfers">
      <h2>Your transfers</h2>
      <ul>
        {transfers.slice(0, 6).map((t) => {
          const status = bridgeStatus(t, now);
          const at = STEPS.findIndex((s) => s.id === status);
          const left = Math.max(0, Date.parse(t.doneAt) - now);
          return (
            <li key={t.id} className="sx-order sx-transfer">
              <div className="sx-order-main">
                <strong>{fmtUnits(t.amountIn)} {t.fromToken} → {fmtUnits(t.amountOut)} {t.toToken}</strong>
                <small>{bridgeChain(t.fromChainId)?.name} → {bridgeChain(t.toChainId)?.name} · {t.providerName} · to {short(t.recipient)}</small>
                <ol className="sx-steps" aria-label="Transfer progress">
                  {STEPS.map((s, i) => (
                    <li key={s.id} className={i < at || status === "received" ? "done" : i === at ? "now" : ""} aria-current={i === at && status !== "received" ? "step" : undefined}>
                      <span className="sx-step-dot">{i < at || status === "received" ? <Check size={11} weight="bold" /> : i === at ? <CircleNotch size={11} className="spin" /> : null}</span>
                      {s.label(t)}
                    </li>
                  ))}
                </ol>
              </div>
              <span className={`sx-status ${status === "received" ? "completed" : "active"}`}>{status === "received" ? "Received" : `~${formatEta(left / 1000)} left`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
