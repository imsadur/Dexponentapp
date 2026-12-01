"use client";
import { ArrowLeft, ArrowSquareOut, ArrowsDownUp, ArrowsLeftRight, CaretDown, ClockCounterClockwise, Info, SlidersHorizontal, Wallet } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isStable, tokenChange, tokenPrice } from "@/domain/trading";
import {
  FEE_TIERS,
  SLIPPAGE_BPS,
  SWAP_CHAINS,
  buildSwap,
  chainFor,
  decodeWord,
  encodeAllowance,
  encodeApprove,
  encodeBalanceOf,
  encodeQuote,
  formatUnits,
  isWrapPair,
  minOut,
  parseUnits,
  routedAddress,
  toHex,
  tokenOn,
  txUrl,
  type SwapChain,
  type SwapToken,
} from "@/domain/uniswap";
import { EMPTY_PREVIEW_WALLET } from "@/domain/preview-scenarios";
import { readHistory, upsertRecord, writeHistory, type SwapRecord } from "@/domain/swap-history";
import { SWAP_HISTORY_EVENT, isPreviewWallet, useApp } from "./provider";
import { ConnectWalletButton, signInHref } from "./sign-in-gate";
import { TokenSelect } from "./swap-pages";
import { AssetIcon, NetworkIcon } from "./ui";

/**
 * Swap from the user's own wallet through Uniswap v3 (QuoterV2 for quotes, SwapRouter02 to execute).
 * A browser wallet gets live quotes and real transactions it must sign; the preview wallet gets
 * reference-price quotes and simulated fills, labelled as such. Signed-in users also see their history.
 */

type Quote = { amountOut: bigint; fee: number; gas: bigint | null };
type Run =
  | { phase: "idle" }
  | { phase: "approve" }
  | { phase: "approving"; hash: string }
  | { phase: "sign" }
  | { phase: "pending"; hash: string }
  | { phase: "done"; hash?: string }
  | { phase: "error"; text: string };

const DEADLINE_SECONDS = 20 * 60;
/** Preview wallet balances (simulated) on its preview network. */
const PREVIEW_BALANCES: Record<string, string> = { ETH: "2.45", WETH: "0", USDC: "8420.5", cbBTC: "0.12", USDT: "1250", WBTC: "0.05", LINK: "140", ARB: "900" };
const PREVIEW_FEE_TIER = 500;

/** Reference price for display, mapping wrapped tokens to their underlying. */
function refPrice(symbol: string) {
  const s = symbol.toUpperCase();
  return tokenPrice(s === "WETH" ? "ETH" : s === "CBBTC" || s === "WBTC" ? "BTC" : s);
}
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const walletMessage = (e: unknown) => {
  const err = e as { code?: number; message?: string };
  if (err?.code === 4001) return "You rejected the request in your wallet. Nothing was sent.";
  if (err?.code === 4902) return "This network isn't added to your wallet yet. Add it in your wallet, then try again.";
  const msg = err?.message || "";
  if (/insufficient funds/i.test(msg)) return "Not enough ETH to pay the network fee.";
  return msg ? `Wallet error: ${msg.slice(0, 140)}` : "Something went wrong in your wallet. Try again.";
};

function rpc<T = string>(method: string, params: unknown[] = []): Promise<T> {
  if (!window.ethereum) return Promise.reject(new Error("No browser wallet found."));
  return window.ethereum.request({ method, params }) as Promise<T>;
}
async function waitForReceipt(hash: string, timeoutMs = 300_000): Promise<"confirmed" | "failed" | "timeout"> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const receipt = await rpc<{ status?: string } | null>("eth_getTransactionReceipt", [hash]).catch(() => null);
    if (receipt?.status) return receipt.status === "0x1" ? "confirmed" : "failed";
    await new Promise((r) => setTimeout(r, 2500));
  }
  return "timeout";
}

/** Best Uniswap v3 quote across fee tiers. Null when no pool has liquidity for the pair. */
async function liveQuote(chain: SwapChain, from: SwapToken, to: SwapToken, amountIn: bigint): Promise<Quote | null> {
  if (isWrapPair(from, to)) return { amountOut: amountIn, fee: 0, gas: null };
  const tokenIn = routedAddress(chain, from);
  const tokenOut = routedAddress(chain, to);
  const results = await Promise.all(
    FEE_TIERS.map((fee) =>
      rpc("eth_call", [{ to: chain.quoter, data: encodeQuote(tokenIn, tokenOut, amountIn, fee) }, "latest"])
        .then((res) => ({ amountOut: decodeWord(res, 0), fee, gas: decodeWord(res, 3) }))
        .catch(() => null),
    ),
  );
  return results.reduce<Quote | null>((best, q) => (q && q.amountOut > 0n && (!best || q.amountOut > best.amountOut) ? q : best), null);
}

/** Reference-price quote for the preview wallet. */
function previewQuote(from: SwapToken, to: SwapToken, amountIn: bigint): Quote | null {
  if (isWrapPair(from, to)) return { amountOut: amountIn, fee: 0, gas: null };
  const pIn = refPrice(from.symbol);
  const pOut = refPrice(to.symbol);
  if (!pIn || !pOut) return null;
  const units = Number(formatUnits(amountIn, from.decimals, from.decimals).replace(/,/g, ""));
  const usd = units * pIn * (1 - PREVIEW_FEE_TIER / 1_000_000);
  const impact = Math.min(0.03, usd / 50_000_000);
  const out = (usd * (1 - impact)) / pOut;
  const amountOut = parseUnits(out.toFixed(to.decimals), to.decimals);
  return amountOut ? { amountOut, fee: PREVIEW_FEE_TIER, gas: 140_000n } : null;
}

export function WalletSwap() {
  const app = useApp();
  const connected = Boolean(app.wallet);
  const preview = connected && isPreviewWallet(app.wallet);
  const signedIn = Boolean(app.session);
  // Preview wallet picks its network here; a browser wallet's network comes from the wallet.
  const [previewChainId, setPreviewChainId] = useState(8453);
  const walletChain = preview ? SWAP_CHAINS.find((c) => c.id === previewChainId) : chainFor(app.walletChain);
  const chain = walletChain ?? SWAP_CHAINS[2];
  const unsupported = connected && !preview && !walletChain;

  const [fromSym, setFromSym] = useState("ETH");
  const [toSym, setToSym] = useState("USDC");
  const from = tokenOn(chain, fromSym) ?? chain.tokens[0];
  const to = tokenOn(chain, toSym) ?? chain.tokens.find((t) => t.symbol === "USDC")!;
  const [amount, setAmount] = useState("");
  const [slippageBps, setSlippageBps] = useState<number>(50);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useState<"swap" | "history">("swap");
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const [balances, setBalances] = useState<Record<string, bigint>>({});
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [gasPrice, setGasPrice] = useState<bigint | null>(null);
  const [history, setHistory] = useState<SwapRecord[]>([]);
  const quoteSeq = useRef(0);
  useEffect(() => {
    const open = () => setView("history");
    window.addEventListener(SWAP_HISTORY_EVENT, open);
    return () => window.removeEventListener(SWAP_HISTORY_EVENT, open);
  }, []);

  // Leaving the network can leave a token that doesn't exist there: fall back to ETH → USDC.
  useEffect(() => {
    if (!tokenOn(chain, fromSym)) setFromSym("ETH");
    if (!tokenOn(chain, toSym)) setToSym(fromSym === "USDC" ? "ETH" : "USDC");
  }, [chain, fromSym, toSym]);

  useEffect(() => {
    setHistory(connected ? readHistory(app.wallet) : []);
  }, [connected, app.wallet]);

  const record = useCallback(
    (r: SwapRecord) => {
      setHistory((list) => {
        const next = upsertRecord(list, r);
        writeHistory(app.wallet, next);
        return next;
      });
    },
    [app.wallet],
  );

  const loadBalances = useCallback(async () => {
    if (!connected || unsupported) return setBalances({});
    if (preview) {
      const stored = previewBalances(app.wallet, chain);
      return setBalances(stored);
    }
    setBalancesLoading(true);
    const entries = await Promise.all(
      chain.tokens.map(async (t) => {
        const raw = t.native
          ? await rpc("eth_getBalance", [app.wallet, "latest"]).catch(() => null)
          : await rpc("eth_call", [{ to: t.address, data: encodeBalanceOf(app.wallet) }, "latest"]).catch(() => null);
        return [t.symbol, raw ? BigInt(raw === "0x" ? 0 : raw) : 0n] as const;
      }),
    );
    setBalances(Object.fromEntries(entries));
    setBalancesLoading(false);
    rpc("eth_gasPrice").then((g) => setGasPrice(BigInt(g))).catch(() => setGasPrice(null));
  }, [connected, unsupported, preview, chain, app.wallet]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const amountIn = parseUnits(amount, from.decimals);
  const invalidAmount = amount !== "" && amount !== "." && amountIn === null && Number(amount) > 0;

  // Debounced quote whenever the pair or amount changes.
  useEffect(() => {
    const seq = ++quoteSeq.current;
    setQuoteError("");
    if (!amountIn || from.symbol === to.symbol || unsupported) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    setQuoting(true);
    const t = setTimeout(async () => {
      const q = preview || !connected ? previewQuote(from, to, amountIn) : await liveQuote(chain, from, to, amountIn);
      if (seq !== quoteSeq.current) return;
      setQuote(q);
      setQuoting(false);
      if (!q) setQuoteError(`No Uniswap pool has liquidity for ${from.symbol} → ${to.symbol} on ${chain.name}.`);
    }, 350);
    return () => clearTimeout(t);
    // amountIn is derived from amount; from/to are derived from the symbols and chain.
  }, [amount, from.symbol, to.symbol, chain.id, preview, connected, unsupported]);

  const balanceIn = balances[from.symbol] ?? 0n;
  const balanceOut = balances[to.symbol] ?? 0n;
  const insufficient = Boolean(amountIn && connected && amountIn > balanceIn);
  const busy = run.phase === "approve" || run.phase === "approving" || run.phase === "sign" || run.phase === "pending";
  const same = from.symbol === to.symbol;
  const wrap = isWrapPair(from, to);
  const outMin = quote ? (wrap ? quote.amountOut : minOut(quote.amountOut, slippageBps)) : 0n;

  // USD: the preview uses reference prices; live mode only prices stablecoins or the stable side of a quote.
  const usdOf = (sym: string, units: number) => {
    if (isStable(sym)) return units;
    if (preview || !connected) {
      const p = refPrice(sym);
      return p ? units * p : null;
    }
    return null;
  };
  const unitsIn = amountIn ? Number(formatUnits(amountIn, from.decimals, from.decimals).replace(/,/g, "")) : 0;
  const unitsOut = quote ? Number(formatUnits(quote.amountOut, to.decimals, to.decimals).replace(/,/g, "")) : 0;
  const usdIn = usdOf(from.symbol, unitsIn) ?? (quote && isStable(to.symbol) ? unitsOut : null);
  const usdOut = usdOf(to.symbol, unitsOut) ?? (quote && isStable(from.symbol) ? unitsIn : null);
  const ethUsd = preview || !connected ? refPrice("ETH") : unitsIn && quote && from.symbol.endsWith("ETH") && isStable(to.symbol) ? unitsOut / unitsIn : null;
  const networkFee = quote?.gas && gasPrice ? quote.gas * gasPrice : preview && quote?.gas ? quote.gas * 30_000_000n : null;

  const cta = unsupported
    ? `Switch to ${SWAP_CHAINS[2].name}`
    : !amountIn
      ? invalidAmount
        ? `Max ${from.decimals} decimals for ${from.symbol}`
        : "Enter an amount"
      : same
        ? "Choose two different tokens"
        : insufficient
          ? `Insufficient ${from.symbol}`
          : quoting
            ? "Fetching best price…"
            : !quote
              ? "No route for this pair"
              : run.phase === "approve"
                ? `Approve ${from.symbol} in your wallet…`
                : run.phase === "approving"
                  ? `Approving ${from.symbol}…`
                  : run.phase === "sign"
                    ? "Confirm in your wallet…"
                    : run.phase === "pending"
                      ? "Swapping…"
                      : wrap
                        ? from.native ? "Wrap" : "Unwrap"
                        : "Swap";
  const canSubmit = unsupported || Boolean(amountIn && quote && !same && !insufficient && !quoting && !busy);

  function reset() {
    setAmount("");
    setRun({ phase: "idle" });
  }
  function pick(side: "from" | "to", sym: string) {
    if (side === "from") {
      if (sym === toSym) setToSym(fromSym);
      setFromSym(sym);
    } else {
      if (sym === fromSym) setFromSym(toSym);
      setToSym(sym);
    }
    setRun({ phase: "idle" });
  }
  function flip() {
    setFromSym(toSym);
    setToSym(fromSym);
    reset();
  }
  async function switchChain(target: SwapChain) {
    if (preview) {
      setPreviewChainId(target.id);
      reset();
      return;
    }
    try {
      await rpc("wallet_switchEthereumChain", [{ chainId: target.hex }]);
      reset();
    } catch (e) {
      setRun({ phase: "error", text: walletMessage(e) });
    }
  }
  function setPercent(pct: number) {
    // Leave some ETH behind for the network fee when spending native ETH.
    const reserve = from.native ? 2n * 10n ** 15n : 0n;
    const spendable = balanceIn > reserve ? balanceIn - reserve : 0n;
    const v = (spendable * BigInt(pct)) / 100n;
    setAmount(v > 0n ? formatUnits(v, from.decimals, from.decimals).replace(/,/g, "") : "");
    setRun({ phase: "idle" });
  }

  async function submit() {
    if (unsupported) return switchChain(SWAP_CHAINS[2]);
    if (!amountIn || !quote || !canSubmit) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const base = {
      id,
      at: new Date().toISOString(),
      chainId: chain.id,
      chain: chain.name,
      from: from.symbol,
      to: to.symbol,
      amountIn: formatUnits(amountIn, from.decimals),
      amountOut: formatUnits(quote.amountOut, to.decimals),
    };
    // Same top-right toast as the perp order pad: "Swapped 10 USDC for 0.002611 ETH".
    const order = { orderType: "Spot", side: "Swap", asset: from.symbol, quote: to.symbol, size: unitsIn } as const;
    const filled = { status: "filled", amountQuote: unitsOut } as const;

    if (preview) {
      const toastId = app.orderToast.start(order, "sending");
      setRun({ phase: "pending", hash: "" });
      await new Promise((r) => setTimeout(r, 1100));
      const next = { ...balances, [from.symbol]: balanceIn - amountIn, [to.symbol]: balanceOut + quote.amountOut };
      savePreviewBalances(app.wallet, chain, next);
      setBalances(next);
      record({ ...base, status: "simulated" });
      app.orderToast.update(toastId, filled);
      setRun({ phase: "idle" });
      setAmount("");
      return;
    }

    let toastId = "";
    try {
      // ERC-20 in: the router needs an allowance first (exact amount, not unlimited).
      if (!from.native && !wrap) {
        const allowance = decodeWord(await rpc("eth_call", [{ to: from.address, data: encodeAllowance(app.wallet, chain.router) }, "latest"]));
        if (allowance < amountIn) {
          setRun({ phase: "approve" });
          const approveHash = await rpc("eth_sendTransaction", [{ from: app.wallet, to: from.address, data: encodeApprove(chain.router, amountIn) }]);
          setRun({ phase: "approving", hash: approveHash });
          const approved = await waitForReceipt(approveHash);
          if (approved !== "confirmed") {
            setRun({ phase: "error", text: approved === "failed" ? `The ${from.symbol} approval failed on-chain. No swap was sent.` : "The approval is still pending. Check your wallet, then try the swap again." });
            return;
          }
        }
      }
      setRun({ phase: "sign" });
      toastId = app.orderToast.start(order, "awaiting_signature");
      const plan = buildSwap(chain, { from, to, amountIn, amountOutMin: outMin, fee: quote.fee, recipient: app.wallet, deadline: BigInt(Math.floor(Date.now() / 1000) + DEADLINE_SECONDS) });
      const hash = await rpc("eth_sendTransaction", [{ from: app.wallet, to: plan.to, data: plan.data, value: toHex(plan.value) }]);
      const explorerUrl = txUrl(chain, hash);
      record({ ...base, status: "pending", hash, explorerUrl });
      app.orderToast.update(toastId, { status: "sending" });
      setRun({ phase: "pending", hash });
      setAmount("");
      const status = await waitForReceipt(hash);
      if (status === "confirmed") {
        record({ ...base, status: "confirmed", hash, explorerUrl });
        app.orderToast.update(toastId, filled);
        setRun({ phase: "done", hash });
      } else if (status === "failed") {
        record({ ...base, status: "failed", hash, explorerUrl });
        app.orderToast.update(toastId, { status: "rejected", rawError: new Error("It failed on-chain, usually because the price moved past your slippage. Your tokens weren't swapped; the network fee was spent.") });
        setRun({ phase: "done", hash });
      } else {
        app.orderToast.update(toastId, { status: "unknown" });
        setRun({ phase: "done", hash });
      }
      void loadBalances();
    } catch (e) {
      // Once the wallet prompt is up, the toast reports the outcome; before that, the card does.
      if (toastId) {
        app.orderToast.update(toastId, (e as { code?: number })?.code === 4001 ? { status: "cancelled" } : { status: "rejected", rawError: new Error(walletMessage(e)) });
        setRun({ phase: "idle" });
      } else setRun({ phase: "error", text: walletMessage(e) });
    }
  }

  const options = chain.tokens.map((t) => t.symbol);
  const pendingHash = run.phase === "approving" || run.phase === "pending" ? run.hash : run.phase === "done" ? run.hash : undefined;

  return (
    <div className="swap-page">
      <header className="swap-head">
        <h1>Swap</h1>
        <span className="swap-venue-tag">Uniswap v3</span>
        {(preview || !connected) && <span className="swap-preview-tag">{preview ? "Preview wallet" : "Preview"}</span>}
      </header>

      <section className="swap-card" aria-label="Swap">
        <div className="swap-card-top">
          {view === "history" ? (
            <button className="swap-back-btn" onClick={() => setView("swap")}>
              <ArrowLeft size={16} /> Swap history
            </button>
          ) : (
            <NetworkPicker chain={chain} unsupported={unsupported} disabled={!connected || busy} onPick={switchChain} />
          )}
          <span className="swap-card-actions">
            {signedIn && connected && (
              <button
                className="swap-icon-btn"
                aria-label={view === "history" ? "Back to swap" : "Swap history"}
                aria-pressed={view === "history"}
                title="Swap history"
                onClick={() => setView((v) => (v === "history" ? "swap" : "history"))}
              >
                <ClockCounterClockwise size={18} />
              </button>
            )}
            {view === "swap" && (
              <button className="swap-icon-btn" aria-label="Swap settings" aria-expanded={showSettings} onClick={() => setShowSettings((s) => !s)}>
                <SlidersHorizontal size={18} />
              </button>
            )}
          </span>
        </div>

        {view === "history" ? (
          signedIn ? (
            <SwapHistory history={history} />
          ) : (
            <div className="swap-history-empty">
              <ClockCounterClockwise size={22} aria-hidden="true" />
              <strong>Sign in to see your swap history</strong>
              <small>
                <Link href={signInHref()}>Sign in</Link> to keep a record of swaps from this wallet.
              </small>
            </div>
          )
        ) : (
          <>
            {showSettings && (
              <div className="swap-settings">
                <span>Max slippage</span>
                <div className="swap-chips">
                  {SLIPPAGE_BPS.map((s) => (
                    <button key={s} aria-pressed={slippageBps === s} onClick={() => setSlippageBps(s)}>{s / 100}%</button>
                  ))}
                </div>
              </div>
            )}

            {unsupported && (
              <p className="swap-result error" role="alert">
                Your wallet is on a network Uniswap swaps aren&apos;t set up for here. Switch to Ethereum, Arbitrum or Base.
              </p>
            )}

            <div className={`swap-box sell ${amountIn ? "focus" : ""} ${insufficient || invalidAmount ? "invalid" : ""}`}>
              <div className="swap-box-top">
                <label htmlFor="wallet-swap-sell">You pay</label>
                {connected && !unsupported && (
                  <span className="swap-balance">
                    <Wallet size={14} aria-hidden="true" /> {balancesLoading ? "…" : formatUnits(balanceIn, from.decimals)} {from.symbol}
                    <button type="button" onClick={() => setPercent(50)} disabled={!balanceIn}>Half</button>
                    <button type="button" onClick={() => setPercent(100)} disabled={!balanceIn}>Max</button>
                  </span>
                )}
              </div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <input
                    id="wallet-swap-sell"
                    inputMode="decimal"
                    placeholder="0.0"
                    value={amount}
                    autoComplete="off"
                    disabled={busy}
                    onChange={(e) => {
                      setAmount(cleanAmount(e.target.value));
                      setRun({ phase: "idle" });
                    }}
                  />
                  <small>{amountIn && usdIn !== null ? `≈ $${usdIn.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : " "}</small>
                </div>
                <TokenSelect label="Token to pay" value={from.symbol} options={options} onChange={(v) => pick("from", v)} />
              </div>
            </div>

            <button className="swap-flip" aria-label="Switch pay and receive tokens" onClick={flip} disabled={busy}>
              <ArrowsDownUp size={16} />
            </button>

            <div className="swap-box buy">
              <div className="swap-box-top">
                <span>You receive (estimated)</span>
                {connected && !unsupported && (
                  <span className="swap-balance">
                    <Wallet size={14} aria-hidden="true" /> {balancesLoading ? "…" : formatUnits(balanceOut, to.decimals)} {to.symbol}
                  </span>
                )}
              </div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <output aria-live="polite" className={quote && amountIn ? "" : "empty"}>
                    {quoting ? "…" : quote && amountIn ? formatUnits(quote.amountOut, to.decimals) : "0.0"}
                  </output>
                  <small>{quote && amountIn && usdOut !== null ? `≈ $${usdOut.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : " "}</small>
                </div>
                <TokenSelect label="Token to receive" value={to.symbol} options={options} onChange={(v) => pick("to", v)} />
              </div>
            </div>

            {quote && amountIn && !same && !quoting && (
              <dl className="swap-details">
                <div>
                  <dt>Rate</dt>
                  <dd>1 {from.symbol} = {unitsIn ? (unitsOut / unitsIn).toLocaleString("en-US", { maximumFractionDigits: unitsOut / unitsIn < 1 ? 6 : 2 }) : "—"} {to.symbol}</dd>
                </div>
                {!wrap && <div><dt>Pool fee</dt><dd>{(quote.fee / 10_000).toFixed(2)}%</dd></div>}
                {!wrap && <div><dt>Max slippage</dt><dd>{slippageBps / 100}%</dd></div>}
                <div><dt>Minimum received</dt><dd>{formatUnits(outMin, to.decimals)} {to.symbol}</dd></div>
                {networkFee !== null && (
                  <div>
                    <dt>Network fee (est.)</dt>
                    <dd>
                      {formatUnits(networkFee, 18, 6)} ETH{ethUsd ? ` · $${(Number(formatUnits(networkFee, 18, 18).replace(/,/g, "")) * ethUsd).toFixed(2)}` : ""}
                    </dd>
                  </div>
                )}
                <div><dt>Route</dt><dd>{wrap ? `WETH contract · ${chain.name}` : `Uniswap v3 · ${chain.name}`}</dd></div>
              </dl>
            )}
            {quoteError && amountIn && !quoting && <p className="swap-result error" role="alert">{quoteError}</p>}

            {connected ? (
              <button className="swap-cta" disabled={!canSubmit} onClick={submit}>{cta}</button>
            ) : (
              <div className="swap-connect">
                <ConnectWalletButton className="swap-cta" label="Connect wallet to swap" />
              </div>
            )}

            {pendingHash && (
              <a className="swap-tx-link" href={txUrl(chain, pendingHash)} target="_blank" rel="noreferrer">
                {run.phase === "approving" ? "Approval" : "Transaction"} {shortHash(pendingHash)} <ArrowSquareOut size={13} aria-hidden="true" />
              </a>
            )}
            {run.phase === "error" && <p className="swap-result error" role="alert">{run.text}</p>}
            {connected && !signedIn && (
              <p className="swap-history-hint">
                <Link href={signInHref()}>Sign in</Link> to keep a history of your swaps.
              </p>
            )}
          </>
        )}
      </section>

      {view === "swap" && (
        <div className="swap-tokens">
          {[from.symbol, to.symbol].filter((t, i, a) => a.indexOf(t) === i).map((t) => {
            const price = refPrice(t);
            const change = isStable(t) ? 0 : tokenChange(t.replace(/^(W|cb)/i, "") || t);
            const token = tokenOn(chain, t);
            return (
              <div className="swap-token-card" key={t}>
                <AssetIcon symbol={t} size={36} />
                <div>
                  <strong>{t}</strong>
                  <small>
                    {connected && token && !unsupported ? `In wallet ${formatUnits(balances[t] ?? 0n, token.decimals, 4)}` : token?.name}
                  </small>
                </div>
                {price !== null && (
                  <div className="swap-token-price">
                    <strong>${price.toLocaleString("en-US", { maximumFractionDigits: price < 1 ? 4 : 2 })}</strong>
                    <small className={change > 0 ? "positive" : change < 0 ? "negative" : ""}>{change > 0 ? "+" : ""}{change.toFixed(2)}% · ref.</small>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="swap-note">
        <Info size={14} aria-hidden="true" />
        {preview
          ? "Preview wallet: quotes use reference prices and swaps are simulated. Nothing is sent on-chain."
          : connected
            ? "Quotes come from Uniswap v3 on-chain. Every swap is signed in your wallet; token prices shown are reference data."
            : "Connect a wallet to get live Uniswap quotes. Until then, quotes use reference prices."}
      </p>
    </div>
  );
}

function NetworkPicker({ chain, unsupported, disabled, onPick }: { chain: SwapChain; unsupported: boolean; disabled: boolean; onPick: (c: SwapChain) => void }) {
  return (
    <span className={`swap-network-pick ${unsupported ? "invalid" : ""}`}>
      <NetworkIcon network={chain.name} size={18} />
      <strong>{unsupported ? "Unsupported network" : chain.name}</strong>
      <CaretDown size={13} aria-hidden="true" />
      <select
        aria-label="Network"
        value={unsupported ? "" : chain.id}
        disabled={disabled}
        onChange={(e) => {
          const next = SWAP_CHAINS.find((c) => c.id === Number(e.target.value));
          if (next) onPick(next);
        }}
      >
        {unsupported && <option value="">Unsupported network</option>}
        {SWAP_CHAINS.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
    </span>
  );
}

const STATUS_LABEL: Record<SwapRecord["status"], string> = { pending: "Pending", confirmed: "Confirmed", failed: "Failed", simulated: "Simulated" };

function SwapHistory({ history }: { history: SwapRecord[] }) {
  const rows = useMemo(() => history, [history]);
  if (!rows.length)
    return (
      <div className="swap-history-empty">
        <ArrowsLeftRight size={22} aria-hidden="true" />
        <strong>No swaps yet</strong>
        <small>Swaps from this wallet will show here.</small>
      </div>
    );
  return (
    <ul className="swap-history" aria-label="Swap history">
      {rows.map((r) => (
        <li key={r.id} className="swap-history-row">
          <span className="swap-order-pair">
            <AssetIcon symbol={r.from} size={24} />
            <AssetIcon symbol={r.to} size={24} />
          </span>
          <div>
            <strong>
              {r.amountIn} {r.from} → {r.amountOut} {r.to}
            </strong>
            <small>
              <time dateTime={r.at}>{new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time> · {r.chain}
            </small>
          </div>
          <span className="swap-history-end">
            <span className={`swap-status ${r.status}`}>{STATUS_LABEL[r.status]}</span>
            {r.explorerUrl && r.hash && (
              <a href={r.explorerUrl} target="_blank" rel="noreferrer" aria-label={`View transaction ${shortHash(r.hash)} on explorer`}>
                <ArrowSquareOut size={14} />
              </a>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* Preview wallet balances, stored per wallet and network so simulated swaps carry over. */
const previewKey = (wallet: string, chain: SwapChain) => `fm:swap-preview:${wallet.toLowerCase()}:${chain.id}`;
function previewBalances(wallet: string, chain: SwapChain): Record<string, bigint> {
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
function savePreviewBalances(wallet: string, chain: SwapChain, balances: Record<string, bigint>) {
  try {
    localStorage.setItem(previewKey(wallet, chain), JSON.stringify(Object.fromEntries(Object.entries(balances).map(([k, v]) => [k, v.toString()]))));
  } catch {
    /* lasts for this visit */
  }
}
