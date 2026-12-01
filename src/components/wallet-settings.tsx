"use client";
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CaretDown,
  Check,
  Copy,
  Flask,
  Leaf,
  LockKey,
  PencilSimple,
  Plug,
  PlugsConnected,
  Plus,
  Trash,
  Wallet,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SWAP_CHAINS, chainFor, formatUnits } from "@/domain/uniswap";
import { WALLET_LABEL_MAX, shortAddress, type SavedWallet } from "@/domain/wallets";
import { relativeTime } from "@/domain/notifications";
import { isPreviewWallet, useApp } from "./provider";
import { Modal, NetworkIcon } from "./ui";
import { verifySensitive } from "./security-settings";

/**
 * Settings → Wallet. One active wallet that DTFs and trades run from, plus the other wallets
 * connected in this browser: add, switch, rename, disconnect and remove. Only public addresses are
 * kept; switching a browser wallet asks the wallet itself to share that account.
 */
export function WalletSettings() {
  const app = useApp();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<SavedWallet | null>(null);
  const active = app.wallet ? app.wallets.find((w) => w.address.toLowerCase() === app.wallet.toLowerCase()) : undefined;
  const others = app.wallets.filter((w) => w !== active);

  return (
    <div className="wset">
      <header className="wset-head">
        <div>
          <h3>Wallets</h3>
          <p>The active wallet is the one you manage DTFs and trade from. Switch any time.</p>
        </div>
        {app.wallets.length > 0 && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add wallet
          </button>
        )}
      </header>

      {app.walletError && (
        <p className="wset-error" role="alert">
          {app.walletError}
        </p>
      )}

      {app.wallet && active ? (
        <ActiveWallet wallet={active} onRemove={() => setRemoving(active)} />
      ) : app.wallets.length ? (
        <div className="wset-none">
          <PlugsConnected size={18} aria-hidden="true" />
          <span>
            <strong>No active wallet</strong>
            <small>Switch to a saved wallet below, or add a new one.</small>
          </span>
        </div>
      ) : (
        <section className="wset-empty" aria-label="Connect a wallet">
          <span className="wset-empty-icon" aria-hidden="true">
            <Wallet size={22} />
          </span>
          <h4>Connect a wallet</h4>
          <p>Manage DTFs, swap and trade from your own wallet. You approve every transaction in it.</p>
          <AddOptions onDone={() => undefined} />
        </section>
      )}

      {others.length > 0 && (
        <section className="wset-list" aria-label="Saved wallets">
          <h4>{app.wallet ? "Other wallets" : "Saved wallets"}</h4>
          <ul>
            {others.map((w) => (
              <SavedRow key={w.address} wallet={w} onRemove={() => setRemoving(w)} />
            ))}
          </ul>
        </section>
      )}

      <ul className="wset-facts">
        <li>
          <LockKey size={16} aria-hidden="true" />
          <span>Dexponent never asks for your seed phrase or private keys. Connecting shares only your public address.</span>
        </li>
        <li>
          <ArrowsClockwise size={16} aria-hidden="true" />
          <span>The network filter in the top bar only filters what you see. Your wallet asks you to switch network before you sign.</span>
        </li>
      </ul>

      {adding && (
        <Modal title="Add a wallet" onClose={() => setAdding(false)} className="wset-modal">
          <p className="wset-modal-intro">Your wallet asks which account to share. You can add several and switch between them here.</p>
          <AddOptions onDone={() => setAdding(false)} />
        </Modal>
      )}
      {removing && <RemoveDialog wallet={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
}

/** Deterministic two-tone avatar from an address, so wallets are easy to tell apart at a glance. */
function WalletAvatar({ address, size = 40 }: { address: string; size?: number }) {
  const h1 = parseInt(address.slice(2, 6), 16) % 360;
  const h2 = (h1 + 60 + (parseInt(address.slice(-4), 16) % 120)) % 360;
  return (
    <span
      className="wset-avatar"
      aria-hidden="true"
      style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${h1} 70% 58%), hsl(${h2} 65% 42%))` }}
    />
  );
}

function KindChip({ wallet }: { wallet: SavedWallet }) {
  return wallet.kind === "preview" ? (
    <span className="wset-kind preview">
      <Flask size={12} aria-hidden="true" /> Preview · never signs
    </span>
  ) : (
    <span className="wset-kind">
      <Wallet size={12} aria-hidden="true" /> Browser wallet
    </span>
  );
}

function ActiveWallet({ wallet, onRemove }: { wallet: SavedWallet; onRemove: () => void }) {
  const app = useApp();
  const preview = isPreviewWallet(wallet.address);
  const chain = chainFor(app.walletChain);
  const managed = app.farmsManagedBy(wallet.address);
  const [copied, setCopied] = useState(false);
  const [balance, setBalance] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (preview || !window.ethereum || !chain) return setBalance(null);
    let live = true;
    window.ethereum
      .request({ method: "eth_getBalance", params: [wallet.address, "latest"] })
      .then((raw) => live && setBalance(formatUnits(BigInt(String(raw)), 18, 4)))
      .catch(() => live && setBalance(null));
    return () => {
      live = false;
    };
  }, [preview, chain, wallet.address]);

  function copy() {
    navigator.clipboard?.writeText(wallet.address).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      },
      () => undefined,
    );
  }

  return (
    <section className="wset-active" aria-label="Active wallet">
      <div className="wset-active-top">
        <WalletAvatar address={wallet.address} size={48} />
        <div className="wset-active-id">
          <span className="wset-active-name">
            <RenameField wallet={wallet} />
            <span className="wset-live">
              <i aria-hidden="true" /> Active
            </span>
          </span>
          <span className="wset-address">
            <span className="mono">{wallet.address}</span>
            <button type="button" className="wset-icon" onClick={copy} aria-label={copied ? "Address copied" : "Copy address"} title="Copy address">
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            {!preview && chain && (
              <a className="wset-icon" href={`${chain.explorer}/address/${wallet.address}`} target="_blank" rel="noreferrer" aria-label={`View on ${chain.name} explorer`} title="View on explorer">
                <ArrowSquareOut size={14} />
              </a>
            )}
          </span>
          <KindChip wallet={wallet} />
        </div>
        <div className="wset-active-actions">
          <button type="button" className="button" onClick={app.disconnect}>
            <Plug size={15} /> Disconnect
          </button>
          <button type="button" className="button wset-danger" onClick={onRemove}>
            <Trash size={15} /> Remove
          </button>
        </div>
      </div>

      <dl className="wset-stats">
        <div>
          <dt>Network</dt>
          <dd>
            <NetworkSelect />
          </dd>
        </div>
        <div>
          <dt>Balance</dt>
          <dd>
            {preview ? (
              <span className="muted">Simulated</span>
            ) : balance !== null ? (
              <span className="mono">{balance} ETH</span>
            ) : (
              <span className="muted">{chain ? "Unavailable" : "Switch network to see"}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>DTFs managed</dt>
          <dd>
            <Link href="/app/farms" className="wset-link">
              <Leaf size={14} aria-hidden="true" /> {managed.length} DTF{managed.length === 1 ? "" : "s"}
            </Link>
          </dd>
        </div>
        <div>
          <dt>Added</dt>
          <dd>{relativeTime(Date.parse(wallet.addedAt), now)}</dd>
        </div>
      </dl>
    </section>
  );
}

function NetworkSelect() {
  const app = useApp();
  const chain = chainFor(app.walletChain);
  const [busy, setBusy] = useState(false);
  return (
    <span className={`wset-network ${chain ? "" : "invalid"}`}>
      <NetworkIcon network={chain?.name ?? "Unsupported network"} size={16} />
      <strong>{busy ? "Switching…" : chain?.name ?? "Unsupported network"}</strong>
      <CaretDown size={12} aria-hidden="true" />
      <select
        aria-label="Wallet network"
        value={chain?.id ?? ""}
        disabled={busy}
        onChange={async (e) => {
          const next = SWAP_CHAINS.find((c) => c.id === Number(e.target.value));
          if (!next) return;
          setBusy(true);
          await app.switchNetwork(next);
          setBusy(false);
        }}
      >
        {!chain && <option value="">Unsupported network</option>}
        {SWAP_CHAINS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Nickname with inline edit. */
function RenameField({ wallet }: { wallet: SavedWallet }) {
  const app = useApp();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(wallet.label);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  function save() {
    app.renameSavedWallet(wallet.address, value);
    setEditing(false);
  }
  if (!editing)
    return (
      <span className="wset-label">
        <strong>{wallet.label}</strong>
        <button
          type="button"
          className="wset-icon"
          aria-label={`Rename ${wallet.label}`}
          title="Rename"
          onClick={() => {
            setValue(wallet.label);
            setEditing(true);
          }}
        >
          <PencilSimple size={14} />
        </button>
      </span>
    );
  return (
    <form
      className="wset-rename"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        ref={input}
        aria-label="Wallet name"
        value={value}
        maxLength={WALLET_LABEL_MAX}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
      />
      <button type="submit" className="button small primary">
        Save
      </button>
      <button type="button" className="button small" onClick={() => setEditing(false)}>
        Cancel
      </button>
    </form>
  );
}

function SavedRow({ wallet, onRemove }: { wallet: SavedWallet; onRemove: () => void }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const [switching, setSwitching] = useState(false);
  const managed = app.farmsManagedBy(wallet.address).length;
  return (
    <li className="wset-row">
      <WalletAvatar address={wallet.address} size={36} />
      <div className="wset-row-id">
        <RenameField wallet={wallet} />
        <small>
          <span className="mono">{shortAddress(wallet.address)}</span> · {wallet.kind === "preview" ? "Preview" : "Browser wallet"} · {managed} DTF{managed === 1 ? "" : "s"} · used {relativeTime(Date.parse(wallet.lastUsedAt), now)}
        </small>
      </div>
      <div className="wset-row-actions">
        <button
          type="button"
          className="button small primary"
          disabled={switching || app.connecting}
          onClick={async () => {
            setSwitching(true);
            await app.switchWallet(wallet.address);
            setSwitching(false);
          }}
        >
          {switching ? "Check your wallet…" : "Switch"}
        </button>
        <button type="button" className="wset-icon wset-danger" aria-label={`Remove ${wallet.label}`} title="Remove" onClick={onRemove}>
          <Trash size={15} />
        </button>
      </div>
    </li>
  );
}

function AddOptions({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const [hasBrowserWallet, setHasBrowserWallet] = useState(true);
  useEffect(() => setHasBrowserWallet(Boolean(window.ethereum)), []);
  const previewSaved = app.wallets.some((w) => w.kind === "preview");
  return (
    <div className="wset-options">
      <button
        type="button"
        className="wset-option"
        disabled={!hasBrowserWallet || app.connecting}
        onClick={async () => {
          if (!(await verifySensitive("Add a wallet to your account"))) return;
          if (await app.addBrowserWallet()) onDone();
        }}
      >
        <span className="wset-option-icon" aria-hidden="true">
          <Wallet size={20} />
        </span>
        <span>
          <strong>{app.connecting ? "Check your wallet…" : "Browser wallet"}</strong>
          <small>{hasBrowserWallet ? "MetaMask, Rabby, Coinbase Wallet and other EVM wallets." : "No browser wallet found. Install one, then reload this page."}</small>
        </span>
      </button>
      <button
        type="button"
        className="wset-option"
        disabled={app.wallet !== "" && isPreviewWallet(app.wallet)}
        onClick={() => {
          app.connectDemo();
          onDone();
        }}
      >
        <span className="wset-option-icon preview" aria-hidden="true">
          <Flask size={20} />
        </span>
        <span>
          <strong>Preview wallet</strong>
          <small>{previewSaved ? "Use the preview wallet again. Simulated balances; nothing is ever signed." : "Explore with simulated balances. Nothing is ever signed or sent."}</small>
        </span>
      </button>
    </div>
  );
}

function RemoveDialog({ wallet, onClose }: { wallet: SavedWallet; onClose: () => void }) {
  const app = useApp();
  const managed = app.farmsManagedBy(wallet.address).length;
  const isActive = app.wallet.toLowerCase() === wallet.address.toLowerCase();
  return (
    <Modal title={`Remove ${wallet.label}?`} onClose={onClose}>
      <p className="wset-modal-intro">
        <span className="mono">{shortAddress(wallet.address)}</span> is removed from this browser{isActive ? " and disconnected" : ""}. Funds and DTFs on-chain are not affected, and you can add it again any time.
      </p>
      {managed > 0 && (
        <p className="wset-warn">
          It manages {managed} DTF{managed === 1 ? "" : "s"}. {managed === 1 ? "It" : "They"} won&apos;t show in My DTFs until you connect this wallet again.
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button wset-danger-solid"
          onClick={async () => {
            if (!(await verifySensitive(`Remove ${wallet.label} from this browser`))) return;
            app.forgetWallet(wallet.address);
            onClose();
          }}
        >
          <Trash size={15} /> Remove wallet
        </button>
      </div>
    </Modal>
  );
}
