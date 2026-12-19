"use client";
export type ThemePreference = "light" | "dark" | "system";
import {
  CheckCircle,
  Info,
  SpinnerGap,
  WarningCircle,
  X,
  XCircle,
} from "@phosphor-icons/react";
import {
  useMemo,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ownsFarm, type Farm, type User } from "@/domain/strategy";
import { localDataAdapter, seedFarms } from "@/adapters/data";
import { SESSION_KEY, type Session } from "@/adapters/auth";
import { EMPTY_PREVIEW_WALLET, EMPTY_WALLET_FLAG } from "@/domain/preview-scenarios";
import { emptyProfile, isPlaceholderName, parseProfile, profileKey, type UserProfile } from "@/domain/profile";
import { walletIdentity } from "@/domain/wallet-account";
import { WALLETS_KEY, findWallet, parseWallets, removeWallet, renameWallet, upsertWallet, type SavedWallet } from "@/domain/wallets";
import {
  mapOrderEvent,
  type OrderToastAction,
  type OrderToastEvent,
  type OrderToastOrder,
  type OrderToastView,
} from "@/domain/order-toast";
type ProviderRpc = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, cb: (data: unknown) => void) => void;
  removeListener?: (event: string, cb: (data: unknown) => void) => void;
};
declare global {
  interface Window {
    ethereum?: ProviderRpc;
  }
}
type Context = {
  farms: Farm[];
  /** DTFs the connected wallet manages (empty without a wallet). */
  myFarms: Farm[];
  ready: boolean;
  storageError: string;
  /** True when saved DTFs couldn't be read at load; the seed list is showing instead. */
  farmsLoadError: boolean;
  /** Reads saved DTFs again after a failed load. Returns whether it worked. */
  reloadFarms: () => boolean;
  saveFarm: (farm: Farm) => void;
  deleteFarm: (id: string) => void;
  reset: () => void;
  theme: string;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  profile: User;
  saveProfile: (user: User) => void;
  wallet: string;
  walletChain: string;
  walletError: string;
  connecting: boolean;
  connect: () => Promise<void>;
  /** Connects the preview wallet address when no browser wallet is available. Nothing is signed. */
  connectDemo: () => void;
  disconnect: () => void;
  /** Wallets connected in this browser (public addresses only), most recently used first. */
  wallets: SavedWallet[];
  /** Asks the browser wallet which account to share and makes it active. */
  addBrowserWallet: () => Promise<boolean>;
  /** Makes a saved wallet active. A browser wallet may ask the user to select that account. */
  switchWallet: (address: string) => Promise<boolean>;
  /** Removes a saved wallet from this browser (disconnecting it if active). Nothing on-chain changes. */
  forgetWallet: (address: string) => void;
  renameSavedWallet: (address: string, label: string) => void;
  /** Asks the active wallet to switch network (preview wallet: switches locally). */
  switchNetwork: (chain: { hex: string; name: string }) => Promise<boolean>;
  /** DTFs a given wallet manages. */
  farmsManagedBy: (address: string) => Farm[];
  session: Session | null;
  /** Public profile of the signed-in user (empty fields when not set yet). */
  userProfile: UserProfile;
  saveUserProfile: (profile: UserProfile) => boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
  /** True right after a wallet's first connect created its account (shows the welcome dialog). */
  newAccount: boolean;
  dismissNewAccount: () => void;
  toast: (text: string) => void;
  /** Top-right notification with a title and optional detail line. */
  notify: (notice: Omit<Notice, "id">) => void;
  orderToast: {
    start: (order: OrderToastOrder, initialStatus?: OrderToastEvent["status"]) => string;
    update: (id: string, event: OrderToastEvent) => void;
    dismiss: (id: string) => void;
  };
};
export type Notice = { id: string; kind: "success" | "error"; title: string; body?: string; meta?: string };
/** Preview wallet address. Nothing is ever signed with it. */
const DEMO_WALLET = "0x7a3F9c21B4e8D05a6C1f2E9b8D3c4A5e6F7b8C9d";
/** Fired by a spot toast's "View history" to open the swap card's history view. */
export const SWAP_HISTORY_EVENT = "fm:open-swap-history";
/** True for the built-in preview wallets, which never sign or send anything. */
export const isPreviewWallet = (address: string) => address === DEMO_WALLET || address === EMPTY_PREVIEW_WALLET;
export const DEMO_WALLET_KEY = "fm:demo-wallet";
/** Set after the user connects a browser wallet, so a reload can restore it without a prompt. */
export const BROWSER_WALLET_KEY = "fm:wallet-connected";
type OrderToastRecord = { id: string; order: OrderToastOrder; event: OrderToastEvent; view: OrderToastView };
const AppContext = createContext<Context | null>(null);
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("AppProvider missing");
  return ctx;
}
/**
 * Runs real components against an in-memory copy of the farms: saveFarm changes stay on the page and
 * are never persisted. Used by the /design style guide so demo orders don't touch preview DTFs.
 */
export function AppSandbox({ children }: { children: ReactNode }) {
  const app = useApp();
  const [overrides, setOverrides] = useState<Record<string, Farm>>({});
  const farms = useMemo(() => app.farms.map((farm) => overrides[farm.id] ?? farm), [app.farms, overrides]);
  const value = useMemo<Context>(
    () => ({ ...app, farms, myFarms: app.myFarms.map((farm) => overrides[farm.id] ?? farm), saveFarm: (farm: Farm) => setOverrides((all) => ({ ...all, [farm.id]: farm })) }),
    [app, farms, overrides],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export function AppProvider({ children }: { children: ReactNode }) {
  const [farms, setFarms] = useState<Farm[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [farmsLoadError, setFarmsLoadError] = useState(false);
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>("dark");
  const [systemTheme, setSystemTheme] = useState<"light" | "dark">("dark");
  const theme = themePreference === "system" ? systemTheme : themePreference;
  const [profile, setProfile] = useState<User>({
    name: "Alex Morgan",
    workspace: "Personal workspace",
  });
  const [session, setSession] = useState<Session | null>(null);
  const [wallet, setWallet] = useState("");
  const [walletChain, setWalletChain] = useState("");
  const [walletError, setWalletError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [wallets, setWallets] = useState<SavedWallet[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>(() => emptyProfile());
  const [message, setMessage] = useState("");
  const [orderToasts, setOrderToasts] = useState<OrderToastRecord[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const dismissNotice = useCallback((id: string) => setNotices((list) => list.filter((n) => n.id !== id)), []);
  const notify = useCallback((notice: Omit<Notice, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setNotices((list) => [...list.slice(-2), { ...notice, id }]);
  }, []);
  useEffect(() => {
    try {
      setFarms(localDataAdapter.read());
      const storedTheme = localStorage.getItem("fm:theme");
      if (storedTheme === "light" || storedTheme === "system")
        setThemePreferenceState(storedTheme);
      const raw = localStorage.getItem("fm:profile");
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.name === "string" && typeof p.workspace === "string")
          setProfile(p);
      }
      setWallets(parseWallets(localStorage.getItem(WALLETS_KEY)));
      const previewWallet = localStorage.getItem(DEMO_WALLET_KEY);
      if (previewWallet === "1" || previewWallet === EMPTY_WALLET_FLAG) {
        setWallet(previewWallet === "1" ? DEMO_WALLET : EMPTY_PREVIEW_WALLET);
        setWalletChain("Base");
      }
      const rawSession = localStorage.getItem(SESSION_KEY);
      if (rawSession) {
        const s = JSON.parse(rawSession);
        if (typeof s.name === "string" && typeof s.identifier === "string")
          setSession(s);
      }
    } catch (e) {
      setStorageError(
        e instanceof Error ? e.message : "Local storage is unavailable.",
      );
      setFarms(seedFarms());
      setFarmsLoadError(true);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  // The signed-in account's profile. Its display name is the name shown across the app.
  useEffect(() => {
    if (!session) return setUserProfile(emptyProfile());
    let stored: UserProfile | null = null;
    try {
      stored = parseProfile(localStorage.getItem(profileKey(session.identifier)));
    } catch {
      /* fresh profile */
    }
    const fallbackName = isPlaceholderName(session.name) ? "" : session.name;
    const next = stored ?? emptyProfile(fallbackName, session.method === "email" ? session.identifier : "");
    setUserProfile(next);
    if (next.displayName) setProfile((p) => (p.name === next.displayName ? p : { ...p, name: next.displayName }));
  }, [session]);
  // Wallet-first accounts: a wallet that connects with nobody signed in gets an account. A returning wallet
  // reuses its saved profile; a new one gets a random name and avatar, changeable anytime in Settings → Profile.
  const [newAccount, setNewAccount] = useState(false);
  useEffect(() => {
    if (!ready || !wallet) return;
    const identifier = wallet.toLowerCase();
    // Signed in another way (email, Google…), or already this wallet's account: nothing to do.
    if (session && (session.method !== "wallet" || session.identifier === identifier)) return;
    let stored: UserProfile | null = null;
    try {
      stored = parseProfile(localStorage.getItem(profileKey(identifier)));
    } catch {
      /* storage blocked: the account lasts for this visit */
    }
    if (!stored) {
      const identity = walletIdentity(identifier);
      stored = { ...emptyProfile(identity.name), avatar: identity.avatar };
      try {
        localStorage.setItem(profileKey(identifier), JSON.stringify(stored));
      } catch {
        /* this visit only */
      }
      setNewAccount(true);
      // Created silently, like most onchain apps: a short note instead of a dialog.
      setMessage(`Signed in with your wallet as ${stored.displayName}.`);
    }
    signIn({ name: stored.displayName, method: "wallet", identifier });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, wallet, session]);
  // Every wallet that becomes active is remembered (address and nickname only).
  useEffect(() => {
    if (!wallet) return;
    setWallets((list) => {
      const next = upsertWallet(list, wallet, isPreviewWallet(wallet) ? "preview" : "browser");
      try {
        localStorage.setItem(WALLETS_KEY, JSON.stringify(next));
      } catch {
        /* list lasts for this visit */
      }
      return next;
    });
  }, [wallet]);
  const saveWallets = useCallback((update: (list: SavedWallet[]) => SavedWallet[]) => {
    setWallets((list) => {
      const next = update(list);
      try {
        localStorage.setItem(WALLETS_KEY, JSON.stringify(next));
      } catch {
        /* list lasts for this visit */
      }
      return next;
    });
  }, []);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: light)");
    const sync = () => setSystemTheme(query.matches ? "light" : "dark");
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    const provider = window.ethereum;
    if (!provider) return;
    const accounts = (value: unknown) => {
      const a = value as string[];
      setWallet(a[0] || "");
    };
    const chain = (value: unknown) => setWalletChain(String(value));
    // Restore a previously connected browser wallet silently (eth_accounts never prompts).
    let remembered = false;
    try {
      remembered = localStorage.getItem(BROWSER_WALLET_KEY) === "1";
    } catch {
      /* storage blocked: user reconnects */
    }
    if (remembered)
      Promise.all([provider.request({ method: "eth_accounts" }), provider.request({ method: "eth_chainId" })])
        .then(([list, id]) => {
          const address = (list as string[])[0];
          if (!address) return;
          setWallet(address);
          setWalletChain(String(id));
        })
        .catch(() => {
          /* wallet locked or unavailable: stay disconnected */
        });
    provider.on?.("accountsChanged", accounts);
    provider.on?.("chainChanged", chain);
    return () => {
      provider.removeListener?.("accountsChanged", accounts);
      provider.removeListener?.("chainChanged", chain);
    };
  }, []);
  function persist(next: Farm[]) {
    setFarms(next);
    try {
      localDataAdapter.write(next);
      setStorageError("");
    } catch {
      setStorageError(
        "Could not save changes. Keep this tab open and export your DTFs from Settings.",
      );
    }
  }
  function saveFarm(input: Farm) {
    // The connected wallet becomes the owner the first time it saves a DTF it builds.
    const farm = wallet && !input.owner && input.source !== "demo" ? { ...input, owner: wallet } : input;
    const index = farms.findIndex((f) => f.id === farm.id);
    persist(
      index === -1
        ? [...farms, farm]
        : farms.map((f) => (f.id === farm.id ? farm : f)),
    );
  }
  async function connect() {
    setWalletError("");
    if (!window.ethereum) {
      setWalletError(
        "No browser wallet found. Install an EVM wallet, or continue with the preview wallet.",
      );
      return;
    }
    setConnecting(true);
    try {
      const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];
      const chain = await window.ethereum.request({ method: "eth_chainId" });
      setWallet(accounts[0] || "");
      setWalletChain(String(chain));
      try {
        localStorage.setItem(BROWSER_WALLET_KEY, "1");
      } catch {
        /* restored only for this visit */
      }
    } catch (e) {
      const code = (e as { code?: number }).code;
      setWalletError(
        code === 4001
          ? "Connection declined in your wallet. You can try again."
          : "Wallet connection failed. Open your wallet and try again.",
      );
    } finally {
      setConnecting(false);
    }
  }
  function clearPreviewFlag() {
    try {
      localStorage.removeItem(DEMO_WALLET_KEY);
      localStorage.setItem(BROWSER_WALLET_KEY, "1");
    } catch {
      /* restored only for this visit */
    }
  }
  const walletFailure = (e: unknown) => {
    const code = (e as { code?: number }).code;
    return code === 4001 ? "Request declined in your wallet. Nothing changed." : "Your wallet didn't respond. Open it and try again.";
  };
  /** Opens the wallet's account picker (falls back to a plain connect if the wallet has none). */
  async function pickBrowserAccounts(): Promise<string[]> {
    const eth = window.ethereum!;
    try {
      await eth.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code === 4001) throw e;
      /* wallet has no account picker: use the selected account */
    }
    return (await eth.request({ method: "eth_requestAccounts" })) as string[];
  }
  async function addBrowserWallet() {
    setWalletError("");
    if (!window.ethereum) {
      setWalletError("No browser wallet found. Install an EVM wallet such as MetaMask or Rabby, then reload this page.");
      return false;
    }
    setConnecting(true);
    try {
      const accounts = await pickBrowserAccounts();
      if (!accounts[0]) throw new Error("No account shared");
      const chain = await window.ethereum.request({ method: "eth_chainId" });
      setWallet(accounts[0]);
      setWalletChain(String(chain));
      clearPreviewFlag();
      return true;
    } catch (e) {
      setWalletError(walletFailure(e));
      return false;
    } finally {
      setConnecting(false);
    }
  }
  async function switchWallet(address: string) {
    setWalletError("");
    const saved = findWallet(wallets, address);
    if (!saved) return false;
    if (saved.kind === "preview") {
      const empty = saved.address === EMPTY_PREVIEW_WALLET;
      setWallet(empty ? EMPTY_PREVIEW_WALLET : DEMO_WALLET);
      setWalletChain("Base");
      try {
        localStorage.setItem(DEMO_WALLET_KEY, empty ? EMPTY_WALLET_FLAG : "1");
        localStorage.removeItem(BROWSER_WALLET_KEY);
      } catch {
        /* this visit only */
      }
      return true;
    }
    if (!window.ethereum) {
      setWalletError("No browser wallet found. Open the browser where this wallet is installed.");
      return false;
    }
    setConnecting(true);
    try {
      const match = (list: string[]) => list.find((a) => a.toLowerCase() === saved.address.toLowerCase());
      let found = match((await window.ethereum.request({ method: "eth_accounts" })) as string[]);
      // The wallet only shares the accounts the user picks, so ask when this one isn't shared yet.
      if (!found) found = match(await pickBrowserAccounts());
      if (!found) {
        setWalletError(`Select ${saved.address.slice(0, 6)}…${saved.address.slice(-4)} in your wallet, then try again.`);
        return false;
      }
      const chain = await window.ethereum.request({ method: "eth_chainId" });
      setWallet(found);
      setWalletChain(String(chain));
      clearPreviewFlag();
      return true;
    } catch (e) {
      setWalletError(walletFailure(e));
      return false;
    } finally {
      setConnecting(false);
    }
  }
  function disconnectWallet() {
    setWallet("");
    setWalletChain("");
    // A wallet account is the wallet: disconnecting signs it out.
    if (session?.method === "wallet") {
      setSession(null);
      setNewAccount(false);
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch {
        /* nothing persisted */
      }
    }
    try {
      localStorage.removeItem(DEMO_WALLET_KEY);
      localStorage.removeItem(BROWSER_WALLET_KEY);
    } catch {
      /* nothing stored */
    }
  }
  async function switchNetwork(chain: { hex: string; name: string }) {
    setWalletError("");
    if (isPreviewWallet(wallet)) {
      setWalletChain(chain.name);
      return true;
    }
    if (!window.ethereum) return false;
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chain.hex }] });
      setWalletChain(chain.hex);
      return true;
    } catch (e) {
      const code = (e as { code?: number }).code;
      setWalletError(code === 4902 ? `${chain.name} isn't added to your wallet yet. Add it in your wallet, then try again.` : walletFailure(e));
      return false;
    }
  }
  function signIn(next: Session) {
    setSession(next);
    setProfile((p) => ({ ...p, name: next.name }));
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      const raw = localStorage.getItem("fm:profile");
      const p = raw ? JSON.parse(raw) : { workspace: "Personal workspace" };
      localStorage.setItem("fm:profile", JSON.stringify({ ...p, name: next.name }));
    } catch {
      /* session stays in memory for this visit */
    }
  }
  function signOut() {
    setSession(null);
    setWallet("");
    setWalletChain("");
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      /* nothing persisted */
    }
  }
  function toggleTheme() {
    setThemePreference(theme === "dark" ? "light" : "dark");
  }
  function setThemePreference(next: ThemePreference) {
    setThemePreferenceState(next);
    try {
      localStorage.setItem("fm:theme", next);
    } catch {
      setMessage(
        "Theme changed for this visit. Browser storage is unavailable.",
      );
    }
  }
  function saveProfile(next: User) {
    setProfile(next);
    try {
      localStorage.setItem("fm:profile", JSON.stringify(next));
      setMessage("Workspace preferences saved");
    } catch {
      setMessage("Preferences changed for this visit only.");
    }
  }
  const dismissOrderToast = useCallback((id: string) => {
    setOrderToasts((items) => items.filter((item) => item.id !== id));
  }, []);
  const startOrderToast = useCallback((order: OrderToastOrder, initialStatus: OrderToastEvent["status"] = "sending") => {
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `order-${Date.now()}`;
    const event: OrderToastEvent = { status: initialStatus };
    setOrderToasts((items) => [...items.filter((item) => item.id !== id), { id, order, event, view: mapOrderEvent(order, event) }]);
    return id;
  }, []);
  const updateOrderToast = useCallback((id: string, event: OrderToastEvent) => {
    if (event.rawError) console.error("Order submission failed", event.rawError);
    setOrderToasts((items) => items.map((item) => item.id === id ? { ...item, event, view: mapOrderEvent(item.order, event) } : item));
  }, []);
  // The empty preview wallet (preview scenarios) manages only DTFs recorded under it.
  const myFarms = useMemo(
    () =>
      farms.filter((farm) =>
        wallet === EMPTY_PREVIEW_WALLET ? farm.owner === EMPTY_PREVIEW_WALLET : ownsFarm(farm, wallet, DEMO_WALLET),
      ),
    [farms, wallet],
  );
  return (
    <AppContext.Provider
      value={{
        farms,
        myFarms,
        ready,
        storageError,
        farmsLoadError,
        reloadFarms: () => {
          try {
            setFarms(localDataAdapter.read());
            setFarmsLoadError(false);
            setStorageError("");
            return true;
          } catch {
            setFarmsLoadError(true);
            return false;
          }
        },
        saveFarm,
        deleteFarm: (id) => persist(farms.filter((f) => f.id !== id)),
        reset: () => persist(seedFarms()),
        theme,
        themePreference,
        setThemePreference,
        toggleTheme,
        profile,
        saveProfile,
        wallet,
        walletChain,
        walletError,
        connecting,
        connect,
        connectDemo: () => {
          setWalletError("");
          setWallet(DEMO_WALLET);
          setWalletChain("Base");
          try {
            localStorage.setItem(DEMO_WALLET_KEY, "1");
            // The preview wallet replaces any browser wallet, including after a reload.
            localStorage.removeItem(BROWSER_WALLET_KEY);
          } catch {
            /* preview wallet lasts for this visit only */
          }
        },
        disconnect: disconnectWallet,
        wallets,
        addBrowserWallet,
        switchWallet,
        forgetWallet: (address) => {
          if (wallet && wallet.toLowerCase() === address.toLowerCase()) disconnectWallet();
          saveWallets((list) => removeWallet(list, address));
        },
        renameSavedWallet: (address, label) => saveWallets((list) => renameWallet(list, address, label)),
        switchNetwork,
        farmsManagedBy: (address) =>
          farms.filter((farm) => (address === EMPTY_PREVIEW_WALLET ? farm.owner === EMPTY_PREVIEW_WALLET : ownsFarm(farm, address, DEMO_WALLET))),
        session,
        userProfile,
        saveUserProfile: (next) => {
          if (!session) return false;
          setUserProfile(next);
          setProfile((p) => ({ ...p, name: next.displayName || p.name }));
          try {
            localStorage.setItem(profileKey(session.identifier), JSON.stringify(next));
            const raw = localStorage.getItem("fm:profile");
            const p = raw ? JSON.parse(raw) : { workspace: "Personal workspace" };
            localStorage.setItem("fm:profile", JSON.stringify({ ...p, name: next.displayName || p.name }));
            return true;
          } catch {
            setMessage("Saved for this visit only. Browser storage is unavailable.");
            return false;
          }
        },
        signIn,
        signOut,
        newAccount,
        dismissNewAccount: () => setNewAccount(false),
        toast: setMessage,
        notify,
        orderToast: {
          start: startOrderToast,
          update: updateOrderToast,
          dismiss: dismissOrderToast,
        },
      }}
    >
      {children}
      {/* Every toast (messages, notices, order updates) stacks top-right, just below the top bar. */}
      <div className="toast-region">
        {message && (
          <div role="status" className="toast">
            {message}
          </div>
        )}
        <div className="notice-stack" aria-label="Notifications">
          {notices.map((notice) => <NoticeItem key={notice.id} notice={notice} dismiss={dismissNotice} />)}
        </div>
        <div className="order-toast-stack" aria-label="Order updates">
          {orderToasts.map((toast) => <OrderToastItem key={toast.id} toast={toast} dismiss={dismissOrderToast} />)}
        </div>
      </div>
    </AppContext.Provider>
  );
}

function NoticeItem({ notice, dismiss }: { notice: Notice; dismiss: (id: string) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(notice.id), 6000);
    return () => window.clearTimeout(timer);
  }, [dismiss, notice.id]);
  return (
    <section className={`notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
      {notice.kind === "success" ? <CheckCircle size={20} weight="fill" /> : <XCircle size={20} weight="fill" />}
      <div>
        <strong>{notice.title}</strong>
        {notice.body && <p>{notice.body}</p>}
        {notice.meta && <code>{notice.meta}</code>}
      </div>
      <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(notice.id)}><X size={15} /></button>
    </section>
  );
}

const orderActionLabels: Record<OrderToastAction, string> = {
  view_position: "View position",
  view_order: "View order",
  view_history: "View history",
  details: "Details",
  cancel_rest: "Cancel rest",
  retry_market: "Retry at market",
  edit_price: "Edit price",
  edit_trigger: "Edit trigger",
  add_funds: "Add funds",
  lower_size: "Lower size",
  turn_off_reduce_only: "Turn off Reduce Only",
  approve: "Approve",
  try_again: "Try again",
  copy_ref: "Copy ref",
};

function OrderToastItem({ toast, dismiss }: { toast: OrderToastRecord; dismiss: (id: string) => void }) {
  useEffect(() => {
    if (!toast.view.autoDismissMs) return;
    const timer = window.setTimeout(() => dismiss(toast.id), toast.view.autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast.id, toast.view.autoDismissMs, toast.view.state]);
  const icon = toast.view.spinner
    ? <SpinnerGap size={24} className="order-toast-spinner" />
    : toast.view.kind === "success"
      ? <CheckCircle size={24} weight="fill" />
      : toast.view.kind === "error"
        ? <XCircle size={24} weight="fill" />
        : toast.view.kind === "warning"
          ? <WarningCircle size={24} weight="fill" />
          : <Info size={24} weight="fill" />;
  const actionHref = (action: OrderToastAction) => {
    if (action === "details") return "#filled-orders";
    if (action === "view_history" && toast.order.orderType === "Spot") return "";
    if (action === "view_position" || action === "view_history") return toast.order.farmId ? `/app/farms/manage/?farm=${toast.order.farmId}` : "/app/positions";
    if (action === "view_order") return "#filled-orders";
    if (action === "add_funds") return "/app/positions";
    return "";
  };
  return (
    <section
      className={`order-toast ${toast.view.kind}`}
      role={toast.view.kind === "error" ? "alert" : "status"}
      aria-live={toast.view.kind === "error" ? "assertive" : "polite"}
      style={{ "--toast-duration": `${toast.view.autoDismissMs || 0}ms` } as CSSProperties}
    >
      <span className="order-toast-icon">{icon}</span>
      <div className="order-toast-copy">
        <strong>{toast.view.title}</strong>
        <p>{toast.view.body}</p>
        {!!toast.view.actions.length && (
          <div className="order-toast-actions">
            {toast.view.actions.map((action) => {
              const href = actionHref(action);
              return href
                ? <a key={action} href={href} onClick={() => dismiss(toast.id)}>{orderActionLabels[action]}</a>
                : <button key={action} type="button" onClick={() => { if (action === "view_history") window.dispatchEvent(new Event(SWAP_HISTORY_EVENT)); dismiss(toast.id); }}>{orderActionLabels[action]}</button>;
            })}
          </div>
        )}
      </div>
      <button className="order-toast-dismiss" type="button" aria-label="Dismiss order update" onClick={() => dismiss(toast.id)}><X size={17} /></button>
      {toast.view.autoDismissMs && <span className="order-toast-countdown" />}
    </section>
  );
}
