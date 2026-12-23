"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  CaretDoubleLeft,
  CaretDoubleRight,
  ChartLineUp as Activity,
  ArrowLeft,
  ArrowsClockwise,
  ArrowsLeftRight,
  Bridge,
  CurrencyCircleDollar,
  DownloadSimple as ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  ArrowsDownUp,
  Bell,
  BookOpen,
  Briefcase,
  ChatCircleText,
  Buildings,
  Check,
  CaretDown as ChevronDown,
  CaretRight,
  Question as CircleHelp,
  Compass,
  Pulse,
  DiscordLogo,
  FileText,
  Stack,
  Lifebuoy,
  LinkedinLogo,
  SquaresFour as Grid2X2,
  ChartDonut as LayoutDashboard,
  Leaf,
  List as Menu,
  Monitor,
  Moon,
  Graph as Network,
  Plus,
  MagnifyingGlass as Search,
  GearSix as Settings,
  ShieldCheck,
  SignOut,
  SignIn,
  Sun,
  TelegramLogo,
  TrendUp,
  UserCircle,
  UserPlus,
  Wallet,
  X,
  XLogo,
  RedditLogo,
} from "@phosphor-icons/react";
import { PerpTradingChart } from "@/components/perp-trading-chart";
import {
  families,
  hasFeature,
  simulate,
  templateById,
  templates,
  type Farm,
  type Scenario,
  type StrategyType,
} from "@/domain/strategy";
import {
  farmDetailHref,
  farmTradeHref,
  isFarmWizardRoute,
} from "@/domain/routes";
import {
  findPerpetualMarket,
  filledOrders,
  marketPair,
  maximumOrderNotional,
  percentageToSize,
  perpetualMarkets,
  perpetualPair,
  placeDemoOrder,
  searchPerpetualMarkets,
  sizeToPercentage,
  type PerpetualMarket,
} from "@/domain/trading";
import {
} from "@/domain/metrics";
import {
  Brand,
  AnimatedValue,
  AssetIcon,
  AssetList,
  Badge,
  EmptyState,
  LabelTip,
  Metric,
  Modal,
  money,
  NetworkIcon,
  Notice,
  PageHeading,
  PerformanceChart,
  StrategyIcon,
  TemplateIcon,
  Tip,
} from "./ui";
import { useApp } from "./provider";
import { Wizard, draftProgress } from "./wizard";
import { ManagerWithdrawals } from "./withdrawal-ui";
import { relativeTime } from "@/domain/notifications";
import { SupportCenter, type SupportTarget } from "./support-center";
import { NotificationsPanel, useNotifications } from "./notifications-panel";
import { ConnectWalletButton, EmptyPanel, ManagerNudge, WalletGate, signInHref } from "./sign-in-gate";
import { articleById, articlesIn, helpCategories, popularIssues, supportMailto } from "@/domain/help";
import { DtfStrategies, VIEW_KEY as EXPLORE_VIEW_KEY } from "./dtf-strategies";
import { RecentDepositsTicker } from "./recent-deposits";
import { DtfMark, typeLabel } from "./dtf-shared";
import { SelectMenu, type MenuOption } from "./select-menu";
import {
  attentionReasons,
  isDraftFarm,
  isManagerReturnSort,
  matchesStatus,
  rowReturn,
  sortManagedFarms,
  type ManagerReturnSort,
  type ManagerSort,
  type ManagerStatusFilter,
  type ManagerTypeFilter,
} from "@/domain/manager-sort";
import { TemplateDetail } from "./template-detail";
import { Positions } from "./positions";
import { DtfDetail } from "./dtf-detail";
import { DtfAccess } from "./dtf-access";
import { PriceTicker } from "./price-ticker";

import { DtfMarket } from "./dtf-market";

import {
  formatCount,
  formatDate,
  formatPct,
  formatSignedPct,
  formatSignedUsd,
  formatUsdCompact,
  MISSING,
  toneOf,
} from "@/domain/format";
import { combinedHistory, dtfHistory } from "@/domain/dtf";
import { PerformanceCard, type PerformanceMetric } from "./performance-card";
import { managerRows, type ManagerRow } from "@/domain/positions";
import { managerSummary } from "@/domain/position-metrics";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { FarmHoldings, LiquidateForm, RebalanceForm } from "./manager-actions";
import { PerpBridge, SpotSwap } from "./swap-pages";
import { KeyStatsRow } from "./key-stats";
import { SwapHub, isHubTab } from "./swap-hub";
import { profileSteps } from "@/domain/community";
import { WalletMenu } from "./wallet-menu";
import { MyActivityPage } from "./my-activity";
import { WalletSettings } from "./wallet-settings";
import { TeamSettings } from "./team-settings";
import { Avatar, IdentityText, ProfileSettings, useIdentity } from "./profile-settings";
import { IdleGuard, SecurityPanel, VerifyHost } from "./security-settings";
import { LOGIN_PROMPT_EVENT, SignInDialog, loginMessageFor, type LoginPrompt } from "./sign-in-dialog";
import { chainFor } from "@/domain/uniswap";
import { farmBridgeHref, farmSwapHref } from "@/domain/routes";
import { applyRebalance, venueOf } from "@/domain/swap";
import { PreviewScenarioBar } from "./preview-scenarios";
import type { ActionMenuItem } from "./action-menu";
import { ActivityTab, AssetsTab, DetailsTab, DTF_TABS, DtfHeader, DtfStats, OverviewTab, TransactionsTab, WithdrawalsTab, type DtfTab } from "./manage-dtf";
import { FeesTab } from "./manage-fees";
import { type AttentionAction, type LedgerKind } from "@/domain/dtf-workspace";
import { BrandLoader, OfflineBanner, PagePreviewBar, PageSkeleton, StatusPage, isPagePreview, type SkeletonVariant } from "./loaders";
import { logActivity, type ManagerActivity } from "@/domain/manager-activity";
import { BRAND } from "@/brand";

const legacyNav = [
  { label: "Capital", section: "dashboard", href: "/app/dashboard", icon: LayoutDashboard },
  { label: "Explore DTFs", section: "explore", href: "/app/explore", icon: Compass },
  { label: "My DTFs", section: "farms", href: "/app/farms", icon: Leaf },
  { label: "Strategies", section: "strategies", href: "/app/strategies", icon: Network },
  { label: "DTF Templates", section: "templates", href: "/app/templates", icon: Grid2X2 },
  { label: "Metrics", section: "analytics", href: "/app/analytics", icon: Activity },
];
type NavItem = { label: string; section: string; href: string; icon: typeof Compass; tag?: string };
const investNav: NavItem[] = [
  { label: "Explore DTFs", section: "strategies", href: "/app/strategies", icon: Compass },
  { label: "Positions", section: "positions", href: "/app/positions", icon: Briefcase },
  { label: "My activity", section: "activity", href: "/app/activity", icon: ChatCircleText },
];
const manageNav: NavItem[] = [
  { label: "Overview", section: "dashboard", href: "/app/dashboard", icon: LayoutDashboard },
  { label: "My DTFs", section: "farms", href: "/app/farms", icon: Leaf },
  { label: "DTF Templates", section: "templates", href: "/app/templates", icon: Grid2X2 },
];
const tradeNav: NavItem[] = [
  { label: "Swap", section: "swap", href: "/app/swap", icon: ArrowsDownUp },
  { label: "Market", section: "market", href: "/app/market", icon: Pulse },
];
const accessNav: NavItem = { label: "DTF Access", section: "access", href: "/app/access", icon: ShieldCheck };
const nav: NavItem[] = [...investNav, ...manageNav, ...tradeNav, accessNav];
/** The four destinations on the mobile bottom bar. */
const mobileNav: NavItem[] = [manageNav[0], investNav[0], investNav[1], manageNav[1]];
const pageTitles: Record<string, string> = { settings: "Settings", resources: "Help", trade: "Trade", withdrawals: "Withdrawal requests" };

/** Desktop sidebar pinned open ("1") or a collapsed rail (default). */
const SIDEBAR_KEY = "fm:sidebar-pinned";

export function Workspace({ previewVersion, routeSegments }: { previewVersion?: string; routeSegments?: string[] } = {}) {
  const path = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const app = useApp();
  const [menu, setMenu] = useState(false);
  const identity = useIdentity();
  // Profile steps still open (email, a social link): the sidebar nudges to finish them.
  const profileTodo = app.session ? profileSteps(app.userProfile).filter((s) => s.id !== "kyc" && !s.done).length : 0;
  // Explore's saved layout, so its loading shimmer matches (read after mount to keep hydration stable).
  const [exploreLayout, setExploreLayout] = useState<"grid" | "list">("list");
  useEffect(() => {
    try {
      if (localStorage.getItem(EXPLORE_VIEW_KEY) === "grid") setExploreLayout("grid");
    } catch {
      /* storage blocked: list */
    }
  }, []);
  const [modal, setModal] = useState("");
  // The connect dialog closes once a wallet connects; the top-bar wallet menu takes over from there.
  useEffect(() => {
    if (app.wallet) setModal((m) => (m === "wallet" ? "" : m));
  }, [app.wallet]);
  const [supportOpen, setSupportOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notifications = useNotifications();
  const [supportTarget, setSupportTarget] = useState<SupportTarget | null>(null);
  const [network, setNetwork] = useState("All Chains");
  const [profileMenu, setProfileMenu] = useState(false);
  // Desktop sidebar: a collapsed icon rail by default that opens over the page on hover;
  // the ≫ button pins it open (and pushes the page). Read after mount to keep hydration stable.
  const [sidebarPinned, setSidebarPinned] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(SIDEBAR_KEY) === "1") setSidebarPinned(true);
    } catch {
      /* storage blocked: collapsed */
    }
  }, []);
  const toggleSidebar = () => {
    const next = !sidebarPinned;
    setSidebarPinned(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
    } catch {
      /* lasts for this visit */
    }
  };
  const [utilityMenu, setUtilityMenu] = useState(false);
  const [chainMenu, setChainMenu] = useState(false);
  const [workspaceMenu, setWorkspaceMenu] = useState(false);
  const [users, setUsers] = useState([
    { name: "Alex Morgan", workspace: "Personal workspace" },
    { name: "Priya Shah", workspace: "Growth workspace" },
  ]);
  const [newUserName, setNewUserName] = useState("");
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const segments = routeSegments || path.split("/").filter(Boolean);
  const section = previewVersion ? "dashboard" : segments[1] || "dashboard";
  const isTrade = section === "trade";
  const isV2 = previewVersion !== "v1";
  const activeNav = isV2 ? nav : legacyNav;
  const isWizard = isFarmWizardRoute(segments);
  // Actions that need an account (create a DTF; trade, swap or bridge from a DTF you manage).
  // A signed-out tap on one of those links, or an action calling requestLogin(), opens a small
  // "You need to log in" popup; Login returns here afterwards.
  const [loginPrompt, setLoginPrompt] = useState<LoginPrompt | null>(null);
  useEffect(() => {
    if (!app.ready || app.session) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const url = new URL(a.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      const message = loginMessageFor(url.pathname, url.searchParams);
      if (!message) return;
      e.preventDefault();
      e.stopPropagation();
      setLoginPrompt({ message, next: url.pathname + url.search });
    };
    const onRequest = (e: Event) => setLoginPrompt((e as CustomEvent<LoginPrompt>).detail);
    document.addEventListener("click", onClick, true);
    window.addEventListener(LOGIN_PROMPT_EVENT, onRequest);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(LOGIN_PROMPT_EVENT, onRequest);
    };
  }, [app.ready, app.session]);
  // Opened one of those pages directly while signed out: ask to log in first.
  const currentHref = path + (searchParams.toString() ? `?${searchParams.toString()}` : "");
  const directLoginMessage = app.ready && !app.session ? loginMessageFor(path, searchParams) : null;
  const queryFarmId = searchParams.get("farm") || "";
  const queryMarket = searchParams.get("market") || "";
  // A DTF's own trade page lives under My DTFs; /app/swap/ alone is the wallet Swap page.
  const navSection = (section === "swap" || section === "bridge") && queryFarmId ? "farms" : section;
  const tradeFarmName = app.farms.find((farm) => farm.id === queryFarmId)?.name || "Perpetual DTF";
  const isFarmDetail = section === "farms" && !isWizard && segments.length > 2 && segments[2] !== "drafts";
  const isStrategyView = section === "strategies" && segments[2] === "view";
  let content;
  if (isWizard)
    content = (
      <Wizard
        key={`${path}:${queryFarmId}`}
        farmId={
          segments[2] === "edit"
            ? queryFarmId
            : segments[3] === "edit"
              ? segments[2]
              : undefined
        }
      />
    );
  else if (section === "dashboard") content = <Dashboard network={network} enhanced={isV2} />;
  else if (section === "explore") content = <ExploreFarms network={network} />;
  else if (
    section === "farms" &&
    (segments.length === 2 || segments[2] === "drafts")
  )
    content = <FarmList drafts={segments[2] === "drafts"} network={network} />;
  else if (section === "farms")
    content = (
      <FarmDetail
        id={segments[2] === "manage" ? queryFarmId : segments[2]}
        tab={segments[3]}
        enhanced={isV2}
      />
    );
  else if (section === "trade")
    content = <TradingDashboard farmId={queryFarmId} initialPair={queryMarket} />;
  // /app/swap/?farm=<id> trades from a Spot DTF; /app/swap/ alone is the user's own Swap / TWAP / Bridge page.
  else if (section === "swap") {
    const tab = searchParams.get("tab");
    content = queryFarmId ? <SpotSwap farmId={queryFarmId} openSide={searchParams.get("side")} openAsset={searchParams.get("asset")} /> : <SwapHub initialTab={isHubTab(tab) ? tab : "swap"} />;
  }
  // /app/bridge/?farm=<id> moves a Perpetual DTF's collateral; /app/bridge/ alone opens the Bridge tab.
  else if (section === "bridge") content = queryFarmId ? <PerpBridge farmId={queryFarmId} /> : <SwapHub initialTab="bridge" />;
  else if (section === "strategies" && isV2 && segments[2] === "view")
    content = <DtfDetail id={searchParams.get("dtf") || ""} />;
  else if (section === "strategies" && isV2) content = <DtfStrategies network={network} />;
  else if (section === "access") content = <DtfAccess />;
  else if (section === "market" && isV2) content = <DtfMarket network={network} />;
  else if (section === "templates" || section === "strategies")
    content = (
      <TemplateLibrary strategies={section === "strategies"} id={segments[2]} />
    );
  else if (section === "analytics") content = <Analytics network={network} />;
  else if (section === "positions") content = <Positions network={network} />;
  else if (section === "activity") content = <MyActivityPage network={network} />;
  else if (section === "withdrawals") content = <AllWithdrawals network={network} />;
  else if (section === "settings")
    content = <WorkspaceSettings tab={segments[2]} />;
  else if (section === "resources")
    content = (
      <Resources
        onOpenSupport={(target) => {
          setSupportTarget(target ? { ...target, nonce: Date.now() } : null);
          setSupportOpen(true);
        }}
      />
    );
  else
    content = (
      <EmptyState
        title="Page not found"
        description="Return to your overview to continue."
        href="/app/dashboard"
        label="Open overview"
      />
    );
  // Manager views follow the connected wallet; signing in is only needed to launch a DTF.
  // Overview and My DTFs keep their layout without a wallet (zeros plus a connect nudge);
  // a single DTF's workspace, Analytics and Trade need a wallet to open.
  if (app.ready && !app.wallet) {
    const editing = isWizard && (segments[2] === "edit" || segments[3] === "edit");
    if (section === "farms" && (isFarmDetail || editing))
      content = (
        <WalletGate
          title="Connect your wallet to manage this DTF"
          body="A DTF's workspace opens for the wallet that manages it. You can still view its public profile."
          secondary={{ label: "Explore DTFs", href: "/app/strategies/" }}
        />
      );
    else if (section === "analytics")
      content = (
        <>
          <PageHeading title="Analytics" />
          <WalletGate
            title="Connect your wallet to see analytics"
            body="Yield, flows and fees for the DTFs you manage."
            secondary={{ label: "Explore DTFs", href: "/app/strategies/" }}
          />
        </>
      );
    else if ((section === "swap" || section === "bridge") && queryFarmId)
      content = (
        <WalletGate
          title={section === "swap" ? "Connect your wallet to trade" : "Connect your wallet to bridge"}
          body="This runs from a DTF you manage."
          secondary={{ label: "My DTFs", href: "/app/farms/" }}
        />
      );
    else if (section === "withdrawals")
      content = (
        <WalletGate
          title="Connect your wallet to see withdrawal requests"
          body="Subscriber withdrawal requests on the DTFs you manage show up here."
          secondary={{ label: "Overview", href: "/app/dashboard/" }}
        />
      );
    else if (section === "trade")
      content = (
        <WalletGate
          title="Connect your wallet to trade"
          body="Trading runs from a Perpetual DTF you manage."
          secondary={{ label: "Explore DTFs", href: "/app/strategies/" }}
        />
      );
  }
  // Loading skeleton shaped like the page that's coming.
  const skeleton: SkeletonVariant = isWizard
    ? "form"
    : isTrade
      ? "trade"
      : section === "swap" || section === "bridge"
        ? "swap"
        : section === "dashboard" || section === "analytics"
          ? "dashboard"
          : isFarmDetail || isStrategyView || section === "dtf"
            ? "detail"
            : section === "strategies" || section === "explore"
              ? exploreLayout === "list" ? "table" : "cards"
              : "table";
  // Preview: ?preview=loading|brand|not-found|load-failed|error|offline shows that state for this page.
  const pagePreview = searchParams.get("preview");
  if (isPagePreview(pagePreview))
    content = (
      <>
        <PagePreviewBar current={pagePreview} />
        {pagePreview === "loading" ? (
          <PageSkeleton variant={skeleton} />
        ) : pagePreview === "brand" ? (
          <BrandLoader />
        ) : (
          <StatusPage kind={pagePreview} simulated onRetry={() => router.replace(path)} />
        )}
      </>
    );
  return (
    <div className={`app-shell ${isTrade || isWizard ? "trade-shell" : ""} ${isWizard ? "wizard-shell" : ""} ${sidebarPinned ? "sb-pinned" : "sb-collapsed"}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {menu && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`sidebar ${menu ? "open" : ""} ${profileMenu ? "sb-hold" : ""}`}>
        <Brand />
        <button
          type="button"
          className="sb-toggle"
          aria-label={sidebarPinned ? "Collapse sidebar" : "Expand sidebar"}
          aria-pressed={sidebarPinned}
          title={sidebarPinned ? "Collapse sidebar" : "Keep sidebar open"}
          onClick={toggleSidebar}
        >
          {sidebarPinned ? <CaretDoubleLeft size={14} weight="bold" aria-hidden="true" /> : <CaretDoubleRight size={14} weight="bold" aria-hidden="true" />}
        </button>
        {!isV2 && <span className="nav-caption">WORKSPACE</span>}
        {isV2 ? (
          <nav aria-label="Main">
            {([
              ["Invest", investNav],
              ["Manage", manageNav],
              ["Trade", tradeNav],
            ] as const).map(([group, items]) => (
              <div className="nav-group" key={group} role="group" aria-labelledby={`nav-group-${group}`}>
                <span className="nav-group-label" id={`nav-group-${group}`}>{group}</span>
                {items.map((item) => (
                  <Link
                    className={navSection === item.section ? "active" : ""}
                    key={item.href}
                    href={item.href}
                    aria-current={navSection === item.section ? "page" : undefined}
                    onClick={() => setMenu(false)}
                  >
                    <item.icon size={18} />
                    {item.label}
                    {item.tag && <span className="nav-tag">{item.tag}<span className="sr-only">: coming soon</span></span>}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        ) : (
        <nav>
          {activeNav.map((item) => (
            <Link
              className={navSection === item.section ? "active" : ""}
              key={item.href}
              href={item.href}
              title={isTrade || isWizard ? item.label : undefined}
              onClick={() => setMenu(false)}
            >
              <item.icon size={18} />
              {item.label}
              {item.section === "farms" && app.wallet && (
                <span className="nav-count">{app.myFarms.length}</span>
              )}
            </Link>
          ))}
        </nav>
        )}
        {!isV2 && <div className="sidebar-resources">
          <span className="nav-caption">LEARN & EXPLORE</span>
          <Link href="/app/resources">
            <BookOpen size={17} />
            Resources
          </Link>
          <Link href="/app/resources#documentation">
            <FileText size={17} />
            Documentation
            <ArrowUpRight size={13} />
          </Link>
          <button onClick={() => setSupportOpen(true)}>
            <CircleHelp size={17} />
            Support
          </button>
        </div>}
        <div className="sidebar-bottom">
          {isV2 ? (
            <div className="profile-account">
              {profileMenu && (
                <div className="profile-account-menu" role="menu">
                  {profileTodo > 0 && (
                    <Link href="/app/settings" role="menuitem" className="profile-complete-item" onClick={() => setProfileMenu(false)}>
                      <UserCircle size={17} /> Complete your profile
                      <small>{profileTodo} step{profileTodo === 1 ? "" : "s"} left</small>
                    </Link>
                  )}
                  <Link href="/app/settings" role="menuitem" onClick={() => setProfileMenu(false)}>
                    <UserCircle size={17} /> Settings
                  </Link>
                  <Link href="/app/access" role="menuitem" onClick={() => setProfileMenu(false)}>
                    <ShieldCheck size={17} /> DTF Access
                  </Link>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setProfileMenu(false);
                      app.signOut();
                      app.toast("You have been logged out");
                      router.push("/login/");
                    }}
                  >
                    <SignOut size={17} /> Log out
                  </button>
                </div>
              )}
              {app.ready && !app.session ? (
                <Link className="profile-row profile-trigger sidebar-signin" href={signInHref()}>
                  <span className="avatar avatar-brand" aria-hidden="true">
                    <img src={BRAND.mark} alt="" width={20} height={20} />
                  </span>
                  <span className="profile-copy">
                    <strong>Sign in</strong>
                    <small>Subscribers or asset managers</small>
                  </span>
                  <ArrowRight className="workspace-chevron" size={15} aria-hidden="true" />
                </Link>
              ) : (
              <button
                className="profile-row profile-trigger"
                aria-expanded={profileMenu}
                aria-haspopup="menu"
                onClick={() => setProfileMenu((open) => !open)}
              >
                <Avatar name={identity.name} src={identity.avatar} size={36} />
                <span className="profile-copy">
                  <strong>{identity.name}</strong>
                  <small>
                    {profileTodo > 0 && identity.line.state === "guest" ? <span className="profile-cta">Complete your profile</span> : <IdentityText line={identity.line} compact />}
                  </small>
                </span>
                <ChevronDown className={profileMenu ? "workspace-chevron open" : "workspace-chevron"} size={15} />
              </button>
              )}
            </div>
          ) : (
          <>
          <div className="workspace-account">
            {workspaceMenu && (
              <div className="workspace-account-menu">
                <div className="account-menu-heading">
                  <span>Switch user</span>
                  <small>{users.length} profiles</small>
                </div>
                {users.map((user) => (
                  <button
                    key={`${user.name}-${user.workspace}`}
                    className={app.profile.name === user.name ? "selected" : ""}
                    onClick={() => {
                      app.saveProfile(user);
                      setWorkspaceMenu(false);
                      app.toast(`Switched to ${user.name}`);
                    }}
                  >
                    <span className="avatar small-avatar">
                      {user.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                    </span>
                    <span><strong>{user.name}</strong><small>{user.workspace}</small></span>
                    {app.profile.name === user.name && <Check size={15} />}
                  </button>
                ))}
                <button
                  className="add-user-button"
                  onClick={() => {
                    setWorkspaceMenu(false);
                    setModal("add-user");
                  }}
                >
                  <UserPlus size={16} /> Add user
                </button>
              </div>
            )}
            <button
              className="workspace-switch"
              aria-expanded={workspaceMenu}
              aria-haspopup="menu"
              onClick={() => setWorkspaceMenu((open) => !open)}
            >
              <span className="avatar small-avatar">
                {app.profile.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
              </span>
              <span>
                <strong>{app.profile.workspace}</strong>
                <small>Strategist workspace</small>
              </span>
              <ChevronDown className={workspaceMenu ? "workspace-chevron open" : "workspace-chevron"} size={15} />
            </button>
          </div>
          <Link
            className={section === "settings" ? "active" : ""}
            href="/app/settings"
          >
            <Settings size={17} />
            Settings
          </Link>
          <button onClick={() => setModal("wallet")}>
            <Wallet size={17} />
            Wallet
            <span className="muted small">
              {app.wallet ? "Connected" : "Connect"}
            </span>
          </button>
          <div className="profile-row">
            <span className="avatar">
              {app.profile.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{app.profile.name}</strong>
              <small>Manager</small>
            </div>
            <button
              className="icon-button"
              aria-label="Toggle color theme"
              onClick={app.toggleTheme}
            >
              {app.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
          </>
          )}
        </div>
      </aside>
      <div className="workspace-main">
        {isV2 && !isTrade && !isWizard && <RecentDepositsTicker />}
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile"
              aria-label="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu size={20} />
            </button>
            {isTrade ? (
              <>
                <Link className="trade-top-back" href={farmDetailHref(queryFarmId)} aria-label="Back to DTF">
                  <ArrowRight className="rotate-180" size={17} />
                </Link>
                <strong>{tradeFarmName}</strong>
              </>
            ) : isFarmDetail ? (
              <Link className="farm-top-back" href="/app/farms"><ArrowRight className="rotate-180" size={14} /> All DTFs</Link>
            ) : isStrategyView ? (
              <StrategyBackLink />
            ) : (
              <strong>{isWizard ? "Create DTF" : activeNav.find((item) => item.section === section)?.label || pageTitles[section] || section.charAt(0).toUpperCase() + section.slice(1)}</strong>
            )}
          </div>
          <div className="topbar-actions">
            {isV2 ? (
              <div className="chain-filter">
                <button
                  className="network-selector chain-trigger"
                  aria-label="Filter workspace by chain"
                  aria-expanded={chainMenu}
                  aria-haspopup="listbox"
                  onClick={() => setChainMenu((open) => !open)}
                >
                  <NetworkIcon network={network === "All Chains" ? "All" : network} size={20} />
                  <span>{network === "All Chains" ? "All" : network}</span>
                  <ChevronDown className={chainMenu ? "workspace-chevron open" : "workspace-chevron"} size={14} />
                </button>
                {chainMenu && (
                  <div className="chain-menu" role="listbox" aria-label="Available chains">
                    {["All Chains", "Base", "Solana"].map((chain) => (
                      <button
                        key={chain}
                        className={network === chain ? "selected" : ""}
                        role="option"
                        aria-selected={network === chain}
                        onClick={() => { setNetwork(chain); setChainMenu(false); }}
                      >
                        <NetworkIcon network={chain === "All Chains" ? "All" : chain} size={22} />
                        <span>{chain === "All Chains" ? "All" : chain}</span>
                        {network === chain && <Check size={15} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <label className="network-selector">
                <NetworkIcon network={network === "All Chains" ? "All" : network} size={20} />
                <select
                  aria-label="Filter workspace by chain"
                  value={network}
                  onChange={(event) => setNetwork(event.target.value)}
                >
                  {["All Chains", "Base", "Solana"].map((chain) => (
                    <option key={chain}>{chain}</option>
                  ))}
                </select>
              </label>
            )}
            {app.wallet ? (
              <WalletMenu network={walletNetwork(app.walletChain)} />
            ) : (
              <button className="button wallet-button" onClick={() => setModal("wallet")} aria-label="Connect wallet" aria-haspopup="dialog">
                Connect
              </button>
            )}
            <button
              className="icon-button notification-button"
              aria-label={notifications.unread ? `Notifications, ${notifications.unread} unread` : "Notifications"}
              aria-haspopup="dialog"
              aria-expanded={notificationsOpen}
              onClick={() => setNotificationsOpen(true)}
            >
              <Bell size={19} />
              {notifications.unread > 0 && <span aria-hidden="true" />}
            </button>
            {isV2 && (
              <div className="utility-account">
                <button
                  className="icon-button"
                  aria-label="Open company menu"
                  aria-expanded={utilityMenu}
                  aria-haspopup="menu"
                  onClick={() => setUtilityMenu((open) => !open)}
                >
                  <Menu size={19} />
                </button>
                {utilityMenu && (
                  <div className="utility-menu" role="menu">
                    <a href="https://dexponent.com/aboutus" target="_blank" rel="noreferrer" role="menuitem"><Buildings size={17} /> Company</a>
                    <a href="https://docs.dexponent.com/" target="_blank" rel="noreferrer" role="menuitem"><BookOpen size={17} /> Resources</a>
                    <a href="https://docs.dexponent.com/" target="_blank" rel="noreferrer" role="menuitem"><FileText size={17} /> Documentation</a>
                    <button className="utility-support" role="menuitem" onClick={() => { setUtilityMenu(false); setSupportOpen(true); }}><Lifebuoy size={17} /> Help &amp; support</button>
                    <hr className="utility-divider" />
                    <span>Join Dexponent</span>
                    <div className="utility-socials">
                      <a href="https://discord.com/invite/yermEKz6rc" target="_blank" rel="noreferrer" aria-label="Dexponent on Discord"><DiscordLogo size={20} /></a>
                      <a href="https://t.me/+5NZOk4DLnWE4ZjY1" target="_blank" rel="noreferrer" aria-label="Dexponent on Telegram"><TelegramLogo size={20} /></a>
                      <a href="https://x.com/Dexponentx" target="_blank" rel="noreferrer" aria-label="Dexponent on X"><XLogo size={20} /></a>
                      <a href="https://www.linkedin.com/company/dexponent/" target="_blank" rel="noreferrer" aria-label="Dexponent on LinkedIn"><LinkedinLogo size={20} /></a>
                      <a href="https://www.reddit.com/r/Dexponent_Official/" target="_blank" rel="noreferrer" aria-label="Dexponent on Reddit"><RedditLogo size={20} /></a>
                    </div>
                    <hr className="utility-divider" />
                    <span id="utility-theme-label">Theme</span>
                    <div className="utility-theme" role="radiogroup" aria-labelledby="utility-theme-label">
                      {([
                        ["light", "Light", Sun],
                        ["dark", "Dark", Moon],
                        ["system", "System", Monitor],
                      ] as const).map(([value, label, Icon]) => (
                        <button
                          key={value}
                          role="radio"
                          aria-checked={app.themePreference === value}
                          className={app.themePreference === value ? "active" : ""}
                          onClick={() => app.setThemePreference(value)}
                        >
                          <Icon size={14} weight={app.themePreference === value ? "fill" : "regular"} /> {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>
        {isV2 && (section === "dashboard" || section === "market" || (section === "strategies" && !isStrategyView)) && <PriceTicker />}
        <main
          id="main"
          className={isWizard ? "main-content wizard-content" : isTrade ? "main-content trade-content" : section === "farms" ? "main-content manage-content" : "main-content"}
        >
          {app.storageError && (
            <Notice tone="warning">
              {app.storageError}{" "}
              <Link href="/app/settings/security">Open settings</Link>
            </Notice>
          )}
          <OfflineBanner />
          {!app.ready && !isPagePreview(pagePreview) ? <PageSkeleton variant={skeleton} /> : content}
        </main>
        <footer className="app-footer">
          <span>
            <span className="environment-dot" /> Preview environment · figures are illustrative
          </span>
        </footer>
      </div>
      <nav className="bottom-nav">
        {(isV2 ? mobileNav : activeNav.slice(0, 4)).map((item) => (
          <Link
            key={item.href}
            className={navSection === item.section ? "active" : ""}
            href={item.href}
          >
            <item.icon size={19} />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
      {modal && (
        <Modal
          title={
            modal === "wallet"
              ? app.wallet ? "Wallet" : "Connect wallet"
              : "Add a workspace user"
          }
          onClose={() => setModal("")}
        >
          {modal === "add-user" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const user = {
                  name: newUserName.trim(),
                  workspace: newWorkspaceName.trim() || "Personal workspace",
                };
                if (!user.name) return;
                setUsers((current) => [...current, user]);
                app.saveProfile(user);
                setNewUserName("");
                setNewWorkspaceName("");
                setModal("");
                app.toast(`${user.name} added`);
              }}
            >
              <p className="muted">Add a profile and switch to it.</p>
              <div className="fields-grid single-column-fields">
                <label className="field"><span>User name</span><input autoFocus value={newUserName} onChange={(event) => setNewUserName(event.target.value)} placeholder="Full name" maxLength={50} required /></label>
                <label className="field"><span>Workspace name</span><input value={newWorkspaceName} onChange={(event) => setNewWorkspaceName(event.target.value)} placeholder="Personal workspace" maxLength={50} /></label>
              </div>
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setModal("")}>Cancel</button>
                <button type="submit" className="button primary" disabled={!newUserName.trim()}><UserPlus size={15} /> Add and switch</button>
              </div>
            </form>
          ) : modal === "wallet" ? (
            <div className="wallet-modal">
              {app.wallet ? (
                <>
                  <div className="wallet-connected">
                    <span className="mono wallet-address">{app.wallet}</span>
                    <span className="wallet-network-chip"><NetworkIcon network={walletNetwork(app.walletChain)} size={14} />{walletNetwork(app.walletChain)}</span>
                  </div>
                  <div className="wallet-modal-actions">
                    <Link className="button full" href="/app/settings/wallet" onClick={() => setModal("")}>
                      Manage wallets
                    </Link>
                    <button className="button full" onClick={() => { app.disconnect(); setModal(""); }}>
                      Disconnect
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">Connect an EVM wallet installed in your browser.</p>
                  <button
                    className="button primary full"
                    disabled={app.connecting}
                    onClick={app.connect}
                  >
                    {app.connecting ? "Waiting for wallet…" : "Browser wallet"}
                  </button>
                </>
              )}
              {app.walletError && (
                <p role="alert" className="field-error">
                  {app.walletError}
                </p>
              )}
              {!app.wallet && (
                <button className="text-link wallet-preview-link" onClick={() => { app.connectDemo(); setModal(""); }}>
                  Continue with preview wallet
                </button>
              )}
            </div>
          ) : null}
        </Modal>
      )}
      <NotificationsPanel open={notificationsOpen} onClose={() => setNotificationsOpen(false)} data={notifications} />
      <SupportCenter open={supportOpen} onOpenChange={setSupportOpen} target={supportTarget} />
      <VerifyHost />
      {(loginPrompt || directLoginMessage) && !app.session && (
        <SignInDialog
          message={loginPrompt?.message ?? directLoginMessage!}
          next={loginPrompt?.next ?? currentHref}
          onClose={() => {
            setLoginPrompt(null);
            // Opened directly: leave the gated page for somewhere viewable.
            if (!loginPrompt && directLoginMessage) router.push(queryFarmId ? farmDetailHref(queryFarmId) : "/app/farms/");
          }}
        />
      )}
      <IdleGuard />
    </div>
  );
}
/** Display name for the connected wallet's chain. */
function walletNetwork(chain: string) {
  const value = chain.toLowerCase();
  if (!value || value === "demo") return "Base";
  const supported = chainFor(chain);
  if (supported) return supported.name;
  if (value.includes("solana")) return "Solana";
  return "Unsupported network";
}
/** Back from a DTF profile: to the Positions tab it was opened from, otherwise to all DTFs. */
function StrategyBackLink() {
  const [from, setFrom] = useState<"lp" | "manager" | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("from");
    setFrom(value === "lp" || value === "manager" ? value : null);
  }, []);
  return from ? (
    <Link className="farm-top-back" href={`/app/positions/?view=${from}`}><ArrowRight className="rotate-180" size={14} /> Positions</Link>
  ) : (
    <Link className="farm-top-back" href="/app/strategies/"><ArrowRight className="rotate-180" size={14} /> All DTFs</Link>
  );
}
function CreateButton() {
  return (
    <Link className="button primary" href="/app/farms/new">
      <Plus size={16} />
      Create DTF
    </Link>
  );
}
function ExploreFarms({ network }: { network: string }) {
  const app = useApp();
  const [query, setQuery] = useState("");
  const farms = app.farms.filter(
    (farm) =>
      farm.source === "demo" &&
      farm.status === "ACTIVE" &&
      (network === "All Chains" || farm.network === network) &&
      farm.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Explore DTFs"
        action={<Link className="button" href="/app/farms">Manager workspace <ArrowRight size={15} /></Link>}
      />
      <section className="explore-intro panel">
        <div>
          <strong>Compare before you deposit</strong>
          <p>Review strategy, fees and documents on each DTF profile.</p>
        </div>
        <div className="explore-stats">
          <span><strong>{farms.length}</strong> active DTFs</span>
          <span><strong>{formatUsdCompact(farms.reduce((sum, farm) => sum + farm.tvl, 0))}</strong> NAV</span>
        </div>
      </section>
      <div className="list-toolbar explore-toolbar">
        <label className="search-input"><Search size={16} /><input aria-label="Search public DTFs" placeholder="Search by DTF name…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      </div>
      <div className="explore-grid">
        {farms.map((farm) => (
          <article className="explore-card" key={farm.id}>
            <div className="card-top">
              <span className={`icon-tile ${farm.type.toLowerCase()}`}>
                {farm.icon ? <img src={farm.icon} alt="" /> : <StrategyIcon type={farm.type} />}
              </span>
            </div>
            <div>
              <span className="farm-kicker"><NetworkIcon network={farm.network} size={18} /> {farm.type} · {farm.network}</span>
              <h2>{farm.name}</h2>
              <p>{String(farm.values.description || "A transparent onchain DTF with clearly defined strategy controls.")}</p>
            </div>
            <div className="explore-card-metrics">
              <div><span>APY</span><strong>{farm.apy}%</strong></div>
              <div><span>NAV</span><strong>{money(farm.tvl, true)}</strong></div>
              <div><span>30D</span><strong className="positive">+{farm.performance}%</strong></div>
            </div>
            <div className="farm-manager-line"><span className="avatar small-avatar">{app.profile.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span>Managed by <strong>{app.profile.name}</strong></span></div>
            <Link className="button primary full" href={farmDetailHref(farm.id)}>Review DTF <ArrowRight size={15} /></Link>
          </article>
        ))}
      </div>
      {!farms.length && <EmptyState title="No matching DTFs" description="Try another DTF name, network, or risk level." />}
    </>
  );
}
/** Manager rows for the connected wallet's DTFs, with one shared clock so every figure agrees. */
function useManagerData(network: string) {
  const app = useApp();
  const { portfolio, connected } = useDtfPortfolio();
  const [now] = useState(() => Date.now());
  // Only DTFs this wallet manages (see ownsFarm).
  const rows = useMemo(
    () => (connected ? managerRows(app.myFarms, app.profile.name, portfolio, now, network) : []),
    [connected, app.myFarms, app.profile.name, portfolio, now, network],
  );
  const summary = useMemo(() => managerSummary(rows), [rows]);
  const byFarm = useMemo(() => new Map(rows.map((row) => [row.farm.id, row])), [rows]);
  return { rows, summary, byFarm, now, connected };
}

const OVERVIEW_METRICS: PerformanceMetric[] = [
  { id: "tvl", label: "NAV" },
  { id: "return", label: "Yield" },
];

/** Banner under the Overview heading when there's nothing to show yet: what's missing and the next step. */
function OverviewBanner({ title, body, note, children }: { title: string; body: string; note?: string; children: ReactNode }) {
  return (
    <section className="overview-banner" aria-label={title}>
      <div className="overview-banner-copy">
        <h2>{title}</h2>
        <p>{body}</p>
        {note && <small>{note}</small>}
      </div>
      <div className="connect-empty-actions">{children}</div>
    </section>
  );
}

/** Overview › Withdrawal requests › View all: every request across the manager's live DTFs. */
function AllWithdrawals({ network }: { network: string }) {
  const { rows } = useManagerData(network);
  const liveDtfs = useMemo(() => rows.filter((row) => row.live).map((row) => row.dtf), [rows]);
  return (
    <div className="wd-page">
      <Link className="swap-back" href="/app/dashboard/">
        <ArrowLeft size={15} /> Overview
      </Link>
      {liveDtfs.length ? (
        <ManagerWithdrawals dtfs={liveDtfs} full />
      ) : (
        <EmptyState
          title="No withdrawal requests yet"
          description="Once you have a live DTF, subscriber withdrawal requests show up here."
          href="/app/farms/new/"
        />
      )}
    </div>
  );
}

function Dashboard({ network }: { network: string; enhanced?: boolean }) {
  const app = useApp();
  const { rows, summary, now, connected } = useManagerData(network);
  const { portfolio } = useDtfPortfolio();
  // DTFs this wallet holds a position in as an LP (for the "invested, not managing yet" banner).
  const investedCount = connected ? Object.keys(portfolio.positions).length : 0;
  const drafts = connected
    ? app.myFarms.filter((farm) => (farm.status === "DRAFT" || farm.status === "SIMULATION") && (network === "All Chains" || farm.network === network))
    : [];
  const live = rows.filter((row) => row.live);
  const liveDtfs = useMemo(() => rows.filter((row) => row.live).map((row) => row.dtf), [rows]);
  const aum = summary.aum;
  const history = useMemo(() => combinedHistory(liveDtfs.map((dtf) => dtfHistory(dtf, now))), [liveDtfs, now]);
  // NAV-weighted target APR, for the Yield target line.
  const targetApr = useMemo(() => {
    const nav = liveDtfs.reduce((sum, dtf) => sum + dtf.tvl, 0);
    return nav > 0 ? liveDtfs.reduce((sum, dtf) => sum + dtf.targetApr * dtf.tvl, 0) / nav : undefined;
  }, [liveDtfs]);
  const byType = (type: StrategyType) => live.filter((row) => row.farm.type === type).reduce((sum, row) => sum + (row.tvl ?? 0), 0);
  const indexShare = aum ? (byType("INDEX") / aum) * 100 : 0;
  const spotShare = aum ? (byType("SPOT") / aum) * 100 : 0;
  const managed = app.myFarms.filter((farm) => rows.some((row) => row.farm.id === farm.id));
  return (
    <div className="overview-page">
      <PreviewScenarioBar />
      <PageHeading
        title="Overview"
        action={<CreateButton />}
      />
      {!connected ? (
        <OverviewBanner
          title="Connect your wallet to see your fund overview"
          body="Track managed capital, performance and subscribers across every DTF you run."
        >
          <ConnectWalletButton />
          <Link className="button" href="/app/strategies/">
            Explore DTFs
          </Link>
        </OverviewBanner>
      ) : investedCount > 0 && !app.myFarms.length ? (
        <OverviewBanner
          title={`You're invested in ${formatCount(investedCount)} DTF${investedCount === 1 ? "" : "s"}. Ready to run your own?`}
          body="Pick a strategy and build your DTF. Once it's live, its performance tracks here."
        >
          <Link className="button primary" href="/app/farms/new/">
            <Plus size={15} /> Create DTF
          </Link>
          <Link className="button" href="/app/positions/">
            View my positions
          </Link>
        </OverviewBanner>
      ) : !live.length && drafts.length ? (
        <OverviewBanner
          title="Finish your first DTF"
          body={`You have ${formatCount(drafts.length)} draft${drafts.length === 1 ? "" : "s"} in progress. Once a DTF is live, its capital, yield and subscribers show here.`}
          note="You can build now and request access before deploying."
        >
          <Link className="button primary" href={drafts.length === 1 ? `/app/farms/new/?draft=${drafts[0].id}` : "/app/farms/drafts/"}>
            <FileText size={15} /> Continue draft
          </Link>
        </OverviewBanner>
      ) : !live.length ? (
        <OverviewBanner
          title="Launch your first DTF"
          body="Once your DTF is live, you'll see managed capital, yield, subscribers and performance here."
          note="You can build now and request access before deploying."
        >
          <Link className="button primary" href="/app/farms/new/">
            <Plus size={15} /> Create DTF
          </Link>
        </OverviewBanner>
      ) : null}
      <KeyStatsRow dtfs={connected ? liveDtfs : []} now={now} scope="overview" emptyCaption={connected ? "No live DTFs yet" : "Connect a wallet to see your DTFs"} />
      {connected && live.length > 0 && <ManagerWithdrawals dtfs={liveDtfs} />}
      <div className="dashboard-middle">
        <div className="dashboard-col">
        <div className="section-heading">
          <div>
            <h2 id="overview-performance">Performance</h2>
            <p>Across your live DTFs</p>
          </div>
        </div>
        <section className="panel portfolio-panel" aria-labelledby="overview-performance">
          {history.length > 1 ? (
            <PerformanceCard history={history} metrics={OVERVIEW_METRICS} targetApr={targetApr} footnote="Simulated" />
          ) : connected && !live.length && network === "All Chains" ? (
            // Wallet connected, nothing live yet: one quiet line, no call to action (the banner above has it).
            <p className="chart-empty-note">Performance will show here after your first DTF goes live.</p>
          ) : (
            <EmptyState
              title={connected ? "No live DTFs" : "No wallet connected"}
              description={
                !connected
                  ? "Connect your wallet to see NAV for the DTFs you manage."
                  : network === "All Chains"
                    ? "NAV appears once a DTF is live."
                    : `You have no live DTFs on ${network}.`
              }
            />
          )}
        </section>
        </div>
        <div className="dashboard-col">
        <div className="section-heading">
          <div>
            <h2 id="overview-allocation">Capital allocation</h2>
            <p>By strategy type</p>
          </div>
        </div>
        <section className="panel allocation-panel" aria-labelledby="overview-allocation">
          <div
            className="allocation-donut"
            role="img"
            aria-label={families.map((f) => `${f.title} ${aum ? Math.round((byType(f.type) / aum) * 100) : 0}%`).join(", ")}
            style={{
              background: aum
                ? `conic-gradient(#818cf8 0 ${indexShare}%, #f472b6 ${indexShare}% ${indexShare + spotShare}%, #3dc486 ${indexShare + spotShare}% 100%)`
                : "var(--border)",
            }}
          >
            <div>
              <span>TYPES</span>
              <AnimatedValue value={String(new Set(live.map((row) => row.farm.type)).size)} />
              <small>in use</small>
            </div>
          </div>
          <div className="allocation-legend">
            {families.map((f) => {
              const amount = byType(f.type);
              return (
                <div key={f.type}>
                  <span className={`legend-dot ${f.type.toLowerCase()}`} />
                  <span>{f.title}</span>
                  <strong>{connected ? `${aum ? Math.round((amount / aum) * 100) : 0}%` : MISSING}</strong>
                  <small>{connected ? formatUsdCompact(amount) : MISSING}</small>
                </div>
              );
            })}
          </div>
          {!live.length && (
            <p className="capital-mix-note">
              {connected ? "Your capital mix appears once a DTF is live." : "Your capital mix appears once a wallet is connected."}
            </p>
          )}
        </section>
        </div>
      </div>
      <div className="section-heading">
        <div>
          <h2>
            My DTFs {managed.length > 0 && <span className="muted">({formatCount(managed.length)})</span>}
          </h2>
        </div>
        {/* Empty: the card below carries the next step, so the header stays quiet. */}
        {/* Two quiet links, same style: drafts to resume, and the full list. */}
        {managed.length > 0 && <div className="section-actions section-links">
          {drafts.length > 0 && (
            <Link className="text-link muted-link" href="/app/farms/drafts" aria-label={`${drafts.length} drafts`}>
              Drafts <span className="section-link-count">{formatCount(drafts.length)}</span>
            </Link>
          )}
          <Link className="text-link" href="/app/farms">
            View all <ArrowRight size={15} />
          </Link>
        </div>}
      </div>
      {connected && managed.length ? (
        <FarmTable farms={managed.slice(0, 4)} rows={rows} connected />
      ) : (
        <>
          {/* No wallet or no DTFs: keep the table's shape so the section reads as "your DTFs go here". */}
          <div className="farm-table-wrap positions-empty-table">
            <table className="farm-table managed-table">
              <thead>
                <tr>
                  {MANAGED_COLUMNS.map((c, i) => (
                    <th key={c} scope="col" className={i > 1 ? "numeric" : undefined}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={MANAGED_COLUMNS.length}>
                    {connected ? (
                      <div className="connect-empty">
                        <span className="empty-panel-icon" aria-hidden="true">
                          <Stack size={20} />
                        </span>
                        <h3>{drafts.length ? "No live DTFs yet" : "No DTFs yet"}</h3>
                        <p>{drafts.length ? "Finish a draft and your first DTF will appear here." : "Your first one will appear here."}</p>
                        <div className="connect-empty-actions">
                          {drafts.length ? (
                            <Link className="button" href="/app/farms/">
                              <FileText size={15} /> Continue draft
                            </Link>
                          ) : (
                            <Link className="button" href="/app/farms/new/">
                              <Plus size={15} /> Create DTF
                            </Link>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="connect-empty">
                        <span className="empty-panel-icon" aria-hidden="true">
                          <Wallet size={20} />
                        </span>
                        <h3>Connect your wallet to see the DTFs you manage</h3>
                        <div className="connect-empty-actions">
                          <ConnectWalletButton />
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const statusTone: Partial<Record<Farm["status"], string>> = { ACTIVE: "mint", READY: "blue", DEPLOYING: "blue", DRAFT: "neutral", SIMULATION: "neutral" };
function statusLabel(status: Farm["status"]) {
  if (status === "SIMULATION") return "Draft";
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function ReturnCell({ row }: { row: ManagerRow | undefined }) {
  if (!row || !row.live || row.ret.value === null) return <>{MISSING}</>;
  const value = row.ret.kind === "apy" ? formatPct(row.ret.value) : formatSignedPct(row.ret.value);
  return (
    <span className="return-cell">
      <strong className={row.ret.kind === "sinceLaunch" ? toneOf(row.ret.value) : undefined}>{value}</strong>
      <small>{row.ret.kind === "apy" ? "APY" : "Since launch"}</small>
    </span>
  );
}

function PeriodReturn({ value }: { value: number | null }) {
  if (value === null) return <>{MISSING}</>;
  return <strong className={`return-cell ${toneOf(value) ?? ""}`}>{formatSignedPct(value)}</strong>;
}

/** Columns of the My DTFs table, reused by its empty state so both line up. */
const MANAGED_COLUMNS = ["DTF", "Status", "NAV", "Return", "24h", "Net flows · 30D", "Subscribers"];

const farmHref = (f: Farm) => (f.status === "DRAFT" || f.status === "SIMULATION" ? `/app/farms/new?draft=${f.id}` : farmDetailHref(f.id));

/** My DTFs (Overview and the My DTFs page): same list style as Explore. The whole row opens the DTF. */
function FarmTable({ farms, rows, connected, returnPeriod }: { farms: Farm[]; rows: ManagerRow[]; connected: boolean; returnPeriod?: ManagerReturnSort }) {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const byFarm = new Map(rows.map((row) => [row.farm.id, row]));
  // Nothing to list: the get-started card stands on its own instead of sitting inside the table box.
  if (!farms.length) return <ManagerNudge connected={connected} />;
  return (
    <div className="dtf-table-wrap explore-table">
      <table className="dtf-table managed-table">
        <thead>
          <tr>
            {MANAGED_COLUMNS.map((c, i) => (
              <th key={c} scope="col" className={i > 1 ? "numeric" : undefined}>
                {c === "Return" && returnPeriod ? `Return · ${RETURN_SHORT[returnPeriod]}` : c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {farms.map((f) => {
            const row = byFarm.get(f.id);
            const live = Boolean(row?.live);
            // The status badge already says Paused / Failed; the note adds what it doesn't.
            const reasons = attentionReasons(f, row).filter((r) => r.label !== "Paused" && r.label !== "Deploy failed");
            const attention = reasons.length ? { first: reasons[0].label, all: reasons.map((r) => r.label).join(" · ") } : null;
            return (
              <tr key={f.id} onClick={() => router.push(farmHref(f))}>
                <td>
                  <span className="dtf-row-name">
                    <span className={`dtf-logo ${f.type.toLowerCase()} ${f.icon ? "has-img" : "gen"}`}>
                      {f.icon ? <img src={f.icon} alt="" /> : <DtfMark id={f.id} type={f.type} />}
                    </span>
                    <span>
                      <Link className="dtf-row-link" href={farmHref(f)} onClick={(event) => event.stopPropagation()}>{f.name || "Untitled DTF"}</Link>
                      <small>
                        <span className={`dtf-type ${f.type.toLowerCase()}`}>{typeLabel[f.type]}</span>
                        <span className="dtf-row-network" title={f.network}>
                          <NetworkIcon network={f.network} size={16} />
                          <span className="sr-only">{f.network}</span>
                        </span>
                      </small>
                    </span>
                  </span>
                </td>
                <td>
                  <span className="managed-status">
                    <Badge tone={statusTone[f.status] ?? "amber"}>{statusLabel(f.status)}</Badge>
                    {attention && <small className="managed-attn" title={attention.all}>{attention.first}</small>}
                  </span>
                </td>
                <td className="numeric">{live ? formatUsdCompact(row!.tvl) : MISSING}</td>
                <td className="numeric">
                  {returnPeriod ? <PeriodReturn value={rowReturn(row, returnPeriod, now)} /> : <ReturnCell row={row} />}
                </td>
                <td className={`numeric ${toneOf(live ? row!.change24hPct : null) ?? ""}`}>
                  {live ? formatSignedPct(row!.change24hPct) : MISSING}
                </td>
                <td className={`numeric ${toneOf(live ? row!.netFlows30d : null) ?? ""}`}>
                  {live ? formatSignedUsd(row!.netFlows30d, true) : MISSING}
                </td>
                <td className="numeric">{live ? formatCount(row!.depositors) : MISSING}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const SORT_OPTIONS: MenuOption<ManagerSort>[] = [
  { value: "attention", label: "Needs attention" },
  { value: "nav", label: "Net asset value" },
  { value: "flows", label: "Net flows (30D)" },
  { value: "subscribers", label: "Most subscribers" },
  { value: "fees", label: "Fees earned" },
  { value: "updated", label: "Recently updated" },
];
const RETURN_OPTIONS: MenuOption<ManagerReturnSort>[] = [
  { value: "ret24h", label: "24 hours" },
  { value: "ret7d", label: "7 days" },
  { value: "ret30d", label: "30 days" },
  { value: "retAll", label: "Since launch" },
];
const RETURN_SHORT: Record<ManagerReturnSort, string> = { ret24h: "24H", ret7d: "7D", ret30d: "30D", retAll: "since launch" };
const TYPE_OPTIONS: MenuOption<ManagerTypeFilter>[] = [
  { value: "ALL", label: "All types" },
  ...(["INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"] as const).map((t) => ({ value: t, label: typeLabel[t] })),
];
const STATUS_OPTIONS: MenuOption<ManagerStatusFilter>[] = [
  { value: "ALL", label: "All statuses" },
  { value: "LIVE", label: "Live" },
  { value: "PAUSED", label: "Paused" },
  { value: "FAILED", label: "Deploy failed" },
  { value: "DRAFT", label: "Drafts" },
];

function FarmList({ drafts, network }: { drafts: boolean; network: string }) {
  const app = useApp();
  const { rows, connected } = useManagerData("All Chains");
  const farms = app.myFarms;
  const [query, setQuery] = useState("");
  const [type, setType] = useState<ManagerTypeFilter>("ALL");
  const [status, setStatus] = useState<ManagerStatusFilter>("ALL");
  const [sort, setSort] = useState<ManagerSort | ManagerReturnSort>("attention");
  const [lastRank, setLastRank] = useState<ManagerSort>("attention");
  const [lastReturn, setLastReturn] = useState<ManagerReturnSort>("ret24h");
  const [deleting, setDeleting] = useState<Farm | null>(null);
  const isDraft = isDraftFarm;
  const draftCount = farms.filter(isDraft).length;
  const filtered = farms.filter(
    (f) =>
      (network === "All Chains" || f.network === network) &&
      (!drafts || isDraft(f)) &&
      (type === "ALL" || f.type === type) &&
      (drafts || matchesStatus(f, status)) &&
      f.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const visible = drafts
    ? filtered.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    : sortManagedFarms(filtered, rows, sort);
  const filtersOn = type !== "ALL" || (!drafts && status !== "ALL") || query.trim() !== "";
  const heading = (
    <>
      <PreviewScenarioBar />
      <PageHeading title={drafts ? "Drafts" : "My DTFs"} action={<CreateButton />} />
    </>
  );
  const allDrafts = farms.filter(isDraft);
  const hasLive = farms.some((f) => !isDraft(f));

  // 1. No wallet: one card, nothing else to filter.
  if (!connected)
    return (
      <>
        {heading}
        <EmptyPanel
          icon={<Wallet size={20} />}
          title="Connect your wallet"
          body="Connect the wallet you manage DTFs with to see your DTFs and drafts, or start your first one."
        >
          <ConnectWalletButton />
        </EmptyPanel>
      </>
    );
  // 2. Wallet, nothing built yet.
  if (!farms.length)
    return (
      <>
        {heading}
        <EmptyPanel
          icon={<Stack size={20} />}
          title="Create your first DTF"
          body="This wallet isn't managing any DTFs yet. Pick a strategy, set your terms and go live in a few guided steps."
          note="You can build now and request access before deploying."
        >
          <Link className="button primary" href="/app/farms/new/">
            <Plus size={15} /> Create DTF
          </Link>
        </EmptyPanel>
      </>
    );
  // 3. Drafts only: resume them, and explain where live DTFs will appear.
  if (!hasLive)
    return (
      <>
        {heading}
        <section className="draft-resume" aria-labelledby="draft-resume-title">
          <header>
            <div>
              <h2 id="draft-resume-title">Pick up where you left off</h2>
              <p>
                You have {formatCount(allDrafts.length)} DTF draft{allDrafts.length === 1 ? "" : "s"} in progress.
              </p>
            </div>
            <Link className="text-link" href="/app/farms/new/">
              <Plus size={14} /> Create new DTF
            </Link>
          </header>
          <ul>
            {allDrafts
              .slice()
              .sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt))
              .map((f) => {
                const progress = draftProgress(f.step);
                return (
                  <li key={f.id}>
                    <span className="draft-resume-icon" aria-hidden="true">
                      <FileText size={16} />
                    </span>
                    <span className="draft-resume-name">
                      <strong>{f.name || "Untitled DTF"}</strong>
                      <small>
                        Edited {relativeTime(Date.parse(f.updatedAt), Date.now()).toLowerCase()} · Step {progress.stage} of {progress.of}
                      </small>
                    </span>
                    <span className="draft-resume-type">{f.type}</span>
                    <Link className="button" href={`/app/farms/new?draft=${f.id}`} aria-label={`Continue draft ${f.name || "Untitled DTF"}`}>
                      Continue draft
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
        <EmptyPanel
          icon={<Stack size={20} />}
          title="No live DTFs yet"
          body="Finish a draft to launch your first DTF. Live DTFs appear here with their NAV, APY and returns."
        />
      </>
    );

  return (
    <>
      {heading}
      <div className="tabs">
        <Link className={!drafts ? "active" : ""} href="/app/farms">
          All DTFs <span>{formatCount(farms.length)}</span>
        </Link>
        <Link className={drafts ? "active" : ""} href="/app/farms/drafts">
          Drafts <span>{formatCount(draftCount)}</span>
        </Link>
      </div>
      <div className="list-toolbar managed-toolbar">
        <div className="dtf-filters">
          {!drafts && (
            <>
              <SelectMenu
                label="Sort by"
                value={isManagerReturnSort(sort) ? lastRank : sort}
                options={SORT_OPTIONS}
                active={!isManagerReturnSort(sort)}
                onChange={(v) => { setSort(v); setLastRank(v); }}
              />
              <SelectMenu
                label="Sort by return"
                value={isManagerReturnSort(sort) ? sort : lastReturn}
                options={RETURN_OPTIONS}
                active={isManagerReturnSort(sort)}
                buttonLabel={`Returns ${RETURN_SHORT[isManagerReturnSort(sort) ? sort : lastReturn]}`}
                onChange={(v) => { setSort(v); setLastReturn(v); }}
              />
            </>
          )}
          <SelectMenu label="Strategy type" value={type} options={TYPE_OPTIONS} active={type !== "ALL"} onChange={setType} />
          {!drafts && <SelectMenu label="Status" value={status} options={STATUS_OPTIONS} active={status !== "ALL"} onChange={setStatus} />}
        </div>
        <div className="managed-toolbar-end">
          <label className="search-input">
            <Search size={16} />
            <input aria-label="Search DTFs" placeholder="Search DTFs…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <span className="muted small">{formatCount(visible.length)} DTF{visible.length === 1 ? "" : "s"}</span>
        </div>
      </div>
      {drafts ? (
        <div className="draft-grid">
          {visible.map((f) => (
            <section className="panel draft-card" key={f.id}>
              <div className="card-top">
                <span className={`icon-tile ${f.type.toLowerCase()}`}>
                  <StrategyIcon type={f.type} />
                </span>
                <Badge>Draft</Badge>
              </div>
              <h3>{f.name || "Untitled DTF"}</h3>
              <p>
                {f.type.charAt(0) + f.type.slice(1).toLowerCase()} · {f.network}
              </p>
              <div className="draft-progress">
                <div style={{ width: `${(draftProgress(f.step).stage / draftProgress(f.step).of) * 100}%` }} />
              </div>
              <small className="muted">
                Step {draftProgress(f.step).stage} of {draftProgress(f.step).of} · Updated {formatDate(f.updatedAt)}
              </small>
              <div className="card-actions">
                <Link className="button primary" href={`/app/farms/new?draft=${f.id}`}>
                  Continue <ArrowRight size={14} />
                </Link>
                <button
                  className="icon-button"
                  aria-label={`Delete ${f.name || "draft"}`}
                  onClick={() => setDeleting(f)}
                >
                  <X size={17} />
                </button>
              </div>
            </section>
          ))}
          {visible.length === 0 &&
            (!connected ? (
              <ManagerNudge connected={false} />
            ) : (
              <EmptyState
                title={query ? "No matching drafts" : "No drafts"}
                description="Drafts are saved as you build a DTF."
                href="/app/farms/new"
              />
            ))}
        </div>
      ) : visible.length || !filtersOn ? (
        <FarmTable farms={visible} rows={rows} connected={connected} returnPeriod={isManagerReturnSort(sort) ? sort : undefined} />
      ) : (
        <div className="managed-empty">
          <EmptyState icon={<Search size={22} />} title="No DTFs match" description="Try another name, type or status." />
          <button type="button" className="button" onClick={() => { setQuery(""); setType("ALL"); setStatus("ALL"); }}>
            Clear filters
          </button>
        </div>
      )}
      {deleting && (
        <Modal title="Delete this draft?" onClose={() => setDeleting(null)}>
          <p>Delete “{deleting.name || "Untitled DTF"}”? This cannot be undone.</p>
          <div className="modal-actions">
            <button className="button" onClick={() => setDeleting(null)}>
              Keep draft
            </button>
            <button
              className="button danger"
              onClick={() => {
                app.deleteFarm(deleting.id);
                setDeleting(null);
                app.toast("Draft deleted");
              }}
            >
              Delete draft
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function TemplateLibrary({
  strategies,
  id,
}: {
  strategies: boolean;
  id?: string;
}) {
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const t = id ? templateById(id) : null;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("type");
    if (q && ["INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"].includes(q)) setFilter(q);
  }, []);
  if (id && !t)
    return (
      <EmptyState
        title="Template not found"
        description="Explore the available strategies in your library."
        href="/app/templates"
        label="View templates"
      />
    );
  if (t) return <TemplateDetail t={t} />;
  const filtered = templates.filter(
    (t) =>
      (filter === "ALL" || filter === t.type) &&
      `${t.name} ${t.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title={strategies ? "Strategies" : "DTF Templates"}
        action={<CreateButton />}
      />
      {strategies && (
        <div className="family-grid strategy-library">
          {families.map((f) => (
            <button
              className={`family-card ${f.type.toLowerCase()} ${filter === f.type ? "selected" : ""}`}
              key={f.type}
              onClick={() => setFilter(f.type)}
            >
              <span className="icon-tile">
                <StrategyIcon type={f.type} />
              </span>
              <h3>{f.title}</h3>
              <p>{f.description}</p>
            </button>
          ))}
        </div>
      )}
      <div className="library-toolbar">
        <div className="tabs">
          {["ALL", "INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"].map((s) => (
            <button
              key={s}
              className={s === filter ? "active" : ""}
              onClick={() => setFilter(s)}
            >
              {s === "ALL"
                ? "All templates"
                : s.charAt(0) + s.slice(1).toLowerCase()}
              <span>
                {s === "ALL"
                  ? templates.length
                  : templates.filter((t) => t.type === s).length}
              </span>
            </button>
          ))}
        </div>
        <label className="search-input">
          <Search size={16} />
          <input
            aria-label="Search templates"
            placeholder="Find a template…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="template-grid">
        {filtered.map((t) => (
          <Link
            key={t.id}
            href={`/app/templates/${t.id}`}
            className="template-card"
          >
            <div className="card-top">
              <span className={`icon-tile ${t.type.toLowerCase()}`}>
                <TemplateIcon id={t.id} type={t.type} />
              </span>
              <span className={`dtf-type ${t.type.toLowerCase()}`}>{typeLabel[t.type]}</span>
            </div>
            <h3>{t.name}</h3>
            <p>{t.description}</p>
            <div className="template-meta">
              <span>{t.complexity}</span>
            </div>
            <div className="template-bottom">
              <AssetList symbols={t.assets} size={17} />
              <ArrowRight size={16} />
            </div>
          </Link>
        ))}
      </div>
      {!filtered.length && (
        <EmptyState
          title="No matching templates"
          description="Try a different search or strategy family."
        />
      )}
    </>
  );
}
function shortAddress(value: string, start = 6, end = 4) {
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

/** Wallet bridge isn't live yet: say so plainly and point to what works today. */

type DetailAction = "" | "Liquidate" | "Rebalance";

function FarmDetail({ id, tab }: { id: string; tab?: string; enhanced: boolean }) {
  const app = useApp();
  const router = useRouter();
  const farm = app.farms.find((f) => f.id === id);
  const [activeTab, setActiveTab] = useState<DtfTab>(() => (DTF_TABS.find((t) => t.toLowerCase() === tab) ?? "Overview"));
  const [ledgerFilter, setLedgerFilter] = useState<"all" | LedgerKind>("all");
  const [action, setAction] = useState<DetailAction>("");
  if (!farm)
    return (
      <EmptyState
        title="DTF not found"
        description="Check the link, or open the DTF from My DTFs."
        href="/app/farms"
        label="View My DTFs"
      />
    );
  const local = farm.source === "local";
  const live = farm.status === "ACTIVE" || farm.status === "PAUSED";
  function closeAction() {
    setAction("");
  }
  /** Liquidate: recorded in activity only (preview). */
  function recordAction(entry: Omit<ManagerActivity, "id" | "at">) {
    if (!farm) return;
    const logged = logActivity(farm, entry);
    // Liquidation leaves the DTF fully in its base token until the manager swaps back in.
    const base = String(farm.values.asset || "USDC");
    app.saveFarm(
      entry.kind === "liquidate"
        ? { ...logged, values: { ...logged.values, liquidatedAt: logged.updatedAt, ...(farm.type !== "PERPETUAL" ? { spotBalances: JSON.stringify({ [base]: farm.tvl }) } : {}) } }
        : logged,
    );
    app.toast("Recorded in preview. No transaction was sent.");
    closeAction();
  }
  /** Rebalance: balances move back to the indicative allocation (preview, logged in activity). */
  function rebalance() {
    if (!farm) return;
    try {
      app.saveFarm(applyRebalance(farm));
      app.toast("Rebalanced in preview. No transaction was sent.");
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't rebalance. Try again.");
    }
    closeAction();
  }
  function openTab(next: DtfTab, filter: "all" | LedgerKind = "all") {
    setLedgerFilter(filter);
    setActiveTab(next);
  }
  function onAttention(kind: AttentionAction, market?: string) {
    if (!farm) return;
    if (kind === "bridge") router.push(farmBridgeHref(farm.id));
    else if (kind === "trade") router.push(farmSwapHref(farm.id));
    else if (kind === "rebalance") setAction("Rebalance");
    else if (kind === "reduce" || kind === "review-market") router.push(farmTradeHref(farm.id, market));
    else if (kind === "view-withdrawals") openTab("Withdrawals");
  }
  // Signed out: the page stays viewable, but every action needs an account.
  const signedOut = app.ready && !app.session;
  // Header actions: one primary (the DTF's main way to operate), at most one secondary, the rest in "Manage".
  const swapLink = (primary: boolean, label = "Swap") => (
    <Link className={`button ${primary ? "primary" : ""}`} href={farmSwapHref(id, farm.type === "SUPER" ? undefined : { side: "swap" })}><ArrowsLeftRight size={16} /> {label}</Link>
  );
  const rebalanceItem: ActionMenuItem = { key: "rebalance", label: "Rebalance", hint: "Trade back to the target weights", icon: <ArrowsClockwise size={16} aria-hidden="true" />, onSelect: () => setAction("Rebalance") };
  const bridgeItem: ActionMenuItem = { key: "bridge", label: "Bridge assets", hint: "Move margin to the perp venue", icon: <Bridge size={16} aria-hidden="true" />, href: farmBridgeHref(id) };
  const liquidateItem: ActionMenuItem = { key: "liquidate", label: "Liquidate", hint: "Sell every holding to the base token", icon: <CurrencyCircleDollar size={16} aria-hidden="true" />, danger: true, onSelect: () => setAction("Liquidate") };
  let primary: React.ReactNode = null;
  let secondary: React.ReactNode = null;
  let menuItems: ActionMenuItem[] = [];
  if (local) {
    primary = <Link className="button primary" href={`/app/farms/new?draft=${id}`}>Continue setup <ArrowRight size={15} /></Link>;
  } else if (live && signedOut) {
    primary = (
      <Link className="button primary" href={signInHref()}>
        <SignIn size={16} /> {farm.type === "INDEX" ? "Login to manage" : "Login to trade"}
      </Link>
    );
  } else if (live && farm.type === "INDEX") {
    // Index DTFs don't rebalance: the manager swaps, inside each asset's indicative allocation.
    primary = swapLink(true);
    menuItems = [liquidateItem];
  } else if (live && farm.type === "SUPER") {
    // Super DTFs: every action the manager turned on at creation. Perps lead when they're on.
    const perps = hasFeature(farm, "perps");
    const swap = hasFeature(farm, "swap");
    if (perps) primary = <Link className="button primary" href={farmTradeHref(id)}><TrendUp size={16} /> Trade perps</Link>;
    if (swap) (perps ? (secondary = swapLink(false)) : (primary = swapLink(true)));
    menuItems = [...(hasFeature(farm, "rebalance") ? [rebalanceItem] : []), ...(perps ? [bridgeItem] : [])];
  } else if (live && farm.type === "REBALANCED") {
    // Rebalanced DTFs: swap freely between supported tokens, then rebalance back to the indicative allocation.
    primary = swapLink(true);
    secondary = <button className="button" onClick={() => setAction("Rebalance")}><ArrowsClockwise size={16} /> Rebalance</button>;
  } else if (live && (farm.type === "SPOT" || farm.type === "DEGEN")) {
    // Degen DTFs only swap: Trade opens the swap page (Buy / Sell / Swap).
    primary = swapLink(true, "Trade");
  } else if (live) {
    primary = <Link className="button primary" href={farmTradeHref(id)}><TrendUp size={16} /> Trade</Link>;
    secondary = <Link className="button" href={farmBridgeHref(id)}><Bridge size={16} /> Bridge assets</Link>;
  }
  return (
    <div className="dtfw">
      {/* A deployed DTF's configuration is fixed: no edit, pause or archive. Managers operate inside it. */}
      <DtfHeader farm={farm} status={<Badge tone={statusTone[farm.status] ?? "amber"}>{statusLabel(farm.status)}</Badge>} primary={primary} secondary={secondary} menuItems={menuItems} canManage={!signedOut} />
      <DtfStats farm={farm} />
      {local && <Notice>This DTF is not deployed yet. It holds no assets and has no performance.</Notice>}
      <div className="tabs detail-tabs dtfw-tabs" role="tablist" aria-label="DTF sections">
        {DTF_TABS.map((s) => (
          <button key={s} role="tab" aria-selected={activeTab === s} className={activeTab === s ? "active" : ""} onClick={() => openTab(s)}>
            {s}
          </button>
        ))}
      </div>
      {activeTab === "Overview" && <OverviewTab farm={farm} onAction={onAttention} onTab={openTab} />}
      {activeTab === "Details" && <DetailsTab farm={farm} />}
      {activeTab === "Assets" && <AssetsTab farm={farm} />}
      {activeTab === "Transactions" && <TransactionsTab key={ledgerFilter} farm={farm} initialFilter={ledgerFilter} />}
      {activeTab === "Withdrawals" && <WithdrawalsTab farm={farm} />}
      {activeTab === "Fees" && <FeesTab farm={farm} />}
      {activeTab === "Activity" && <ActivityTab farm={farm} />}
      {activeTab === "Holdings" && <FarmHoldings farm={farm} />}
      {action === "Liquidate" && (
        <Modal title={`Liquidate ${farm.name}`} onClose={closeAction}>
          <LiquidateForm farm={farm} onCancel={closeAction} onConfirm={recordAction} />
        </Modal>
      )}
      {action === "Rebalance" && (
        <Modal title={`Rebalance ${farm.name}`} onClose={closeAction}>
          <RebalanceForm farm={farm} onCancel={closeAction} onConfirm={rebalance} />
        </Modal>
      )}
    </div>
  );
}

const perpetualTokenNames: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  SOL: "Solana",
  ARB: "Arbitrum",
  OP: "Optimism",
  AVAX: "Avalanche",
  LINK: "Chainlink",
  DOGE: "Dogecoin",
};

export function TradingDashboard({ farmId, initialPair = "" }: { farmId: string; initialPair?: string }) {
  const app = useApp();
  const farm = app.farms.find((item) => item.id === farmId);
  const [side, setSide] = useState<"Long" | "Short">("Long");
  const [orderType, setOrderType] = useState<"Market" | "Limit">("Market");
  const [size, setSize] = useState("");
  const [sizeUnit, setSizeUnit] = useState<"base" | "quote">("base");
  const [reduceOnly, setReduceOnly] = useState(false);
  const [leverage, setLeverage] = useState(2);
  const [timeframe, setTimeframe] = useState("1H");
  const [limitPrice, setLimitPrice] = useState("");
  const [timeInForce, setTimeInForce] = useState<"GTC" | "IOC" | "ALO">("GTC");
  const [tpslOpen, setTpslOpen] = useState(false);
  const [takeProfit, setTakeProfit] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [orderError, setOrderError] = useState("");
  const [marketQuery, setMarketQuery] = useState("");
  const [marketGroup, setMarketGroup] = useState<"All" | "Major" | "Alt">("All");
  const [selectedPair, setSelectedPair] = useState(initialPair);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [positionDisplay, setPositionDisplay] = useState<"base" | "quote">("base");
  const [tradeSettingsPanel, setTradeSettingsPanel] = useState<"margin" | "leverage" | "account" | null>(null);
  const [marginMode, setMarginMode] = useState<"Cross" | "Isolated">("Cross");
  const [pendingMarginMode, setPendingMarginMode] = useState<"Cross" | "Isolated">("Cross");
  const [accountType, setAccountType] = useState<"Unified" | "Portfolio Margin" | "Manual">("Unified");
  const [pendingAccountType, setPendingAccountType] = useState<"Unified" | "Portfolio Margin" | "Manual">("Unified");
  const [orderBookTab, setOrderBookTab] = useState<"book" | "trades">("book");
  const [orderBookView, setOrderBookView] = useState<"both" | "bids" | "asks">("both");
  // The book shares the chart's compact height: 6 levels a side together, 12 when one side shows.
  const bookLevels = orderBookView === "both" ? 6 : 12;
  const [marketPickerOpen, setMarketPickerOpen] = useState(false);
  const [activityTab, setActivityTab] = useState<"positions" | "open" | "trades" | "orders">("positions");
  const [fundingCountdown, setFundingCountdown] = useState("08:00:00");

  useEffect(() => {
    if (initialPair && findPerpetualMarket(initialPair)) {
      setSelectedPair(initialPair);
      return;
    }
    if (farm && !selectedPair) setSelectedPair(perpetualPair(farm));
  }, [farm, initialPair, selectedPair]);

  useEffect(() => {
    if (!tradeSettingsPanel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTradeSettingsPanel(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [tradeSettingsPanel]);

  useEffect(() => {
    if (!marketPickerOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMarketPickerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [marketPickerOpen]);

  useEffect(() => {
    const updateCountdown = () => {
      const now = Math.floor(Date.now() / 1000);
      const remaining = 28_800 - (now % 28_800);
      const hours = Math.floor(remaining / 3_600);
      const minutes = Math.floor((remaining % 3_600) / 60);
      const seconds = remaining % 60;
      setFundingCountdown([hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":"));
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!app.ready) return <PageSkeleton variant="trade" />;
  if (!farm || !(farm.type === "PERPETUAL" || (farm.type === "SUPER" && hasFeature(farm, "perps"))))
    return (
      <EmptyState
        title="Perpetual DTF not found"
        description="Open trading from an active Perpetual DTF, or a Super DTF with perp trading on."
        href="/app/farms"
        label="View My DTFs"
      />
    );

  const configuredPair = perpetualPair(farm);
  const market =
    findPerpetualMarket(selectedPair || configuredPair) ||
    perpetualMarkets[0];
  const base = market.base;
  const quote = market.quote;
  const pair = marketPair(market);
  const filteredMarkets = searchPerpetualMarkets(marketQuery, marketGroup);
  const precision = market.price > 10_000 ? 0 : 2;
  const formattedPrice = market.price.toLocaleString(undefined, {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
  const chartPoints = Array.from({ length: 72 }, (_, index) => {
    const trend = (index / 71) * market.change * 0.7;
    const wave = Math.sin(index * 0.42) * 0.72 + Math.cos(index * 0.18) * 0.34;
    return market.price * (1 + (trend + wave) / 100);
  });
  const asks = Array.from({ length: 12 }, (_, index) => ({
    // Highest first; the last ask sits one step above the mid price.
    price: market.price * (1 + (12 - index) * 0.00042),
    size: 18.4 + index * 7.9,
    total: 16 + index * 12,
  }));
  const bids = Array.from({ length: 12 }, (_, index) => ({
    price: market.price * (1 - (index + 1) * 0.00038),
    size: 23.8 + index * 6.1,
    total: 21 + index * 11,
  }));
  const clock = Math.floor(Date.now() / 60_000) * 60_000;
  const recentTrades = Array.from({ length: 8 }, (_, index) => ({
    time: new Date(clock - index * 3_000).toLocaleTimeString("en", { hour12: false }),
    price: market.price * (1 + (index % 2 ? -1 : 1) * (index + 1) * 0.00008),
    size: 2.4 + ((index * 17) % 31) / 10,
    side: (index % 3 === 0 ? "sell" : "buy") as "buy" | "sell",
  }));
  const positionSize = Number(farm.values.demoTradeSize || 0);
  const orderHistory = filledOrders(farm).toReversed();
  const activityOrders = orderHistory.length ? orderHistory : recentTrades.slice(0, 5).map((trade, index) => ({
    id: `sample-${index}`,
    pair,
    side: (index % 2 ? "Short" : "Long") as "Long" | "Short",
    type: (index === 1 ? "Limit" : "Market") as "Market" | "Limit",
    size: trade.size * trade.price,
    leverage,
    price: trade.price,
    quote,
    fee: trade.size * trade.price * 0.00035,
    filledAt: new Date(clock - (index * 2 + 1) * 60_000 - index * 7_000).toISOString(),
    base,
    quantity: trade.size,
  }));
  const openOrders = [
    { id: "open-buy", pair, side: "Buy", price: market.price * 0.992, size: Math.max(market.minQuantity, 2 * 10 ** -market.quantityPrecision), status: "Open", updated: new Date(clock - 4 * 60_000).toLocaleString() },
    { id: "open-sell", pair, side: "Sell", price: market.price * 1.008, size: Math.max(market.minQuantity, 4 * 10 ** -market.quantityPrecision), status: "Open", updated: new Date(clock - 5 * 60_000).toLocaleString() },
  ];
  const positionSide = String(farm.values.demoTradeSide || "—");
  const positionPair = String(farm.values.demoTradePair || configuredPair);
  const positionMarket = findPerpetualMarket(positionPair) || market;
  const positionQuote = String(farm.values.demoTradeQuote || positionMarket.quote);
  const entryPrice = Number(farm.values.demoEntryPrice || market.price);
  const positionQuantity = Number(farm.values.demoTradeQuantity || (positionSize && entryPrice ? positionSize / entryPrice : 0));
  const positionLeverage = Number(farm.values.demoTradeLeverage || leverage);
  const positionMatchesMarket = positionPair === pair && positionSize > 0;
  const pnl = positionSize
    ? ((positionMarket.price - entryPrice) / entryPrice) * positionSize * (positionSide === "Short" ? -1 : 1)
    : 0;
  const numericSize = Number(size || 0);
  const executionPrice = orderType === "Market" ? market.price : Number(limitPrice);
  const configuredMargin = Math.max(0, Number(farm.values.margin || 0));
  const marginInUse = positionMatchesMarket ? positionSize / Math.max(1, positionLeverage) : 0;
  const availableMargin = Math.max(0, configuredMargin - marginInUse);
  const availableNotional = maximumOrderNotional({ availableMargin, leverage });
  const normalMaxSize = Number.isFinite(executionPrice) && executionPrice > 0 ? availableNotional / executionPrice : 0;
  const maxSize = reduceOnly && positionMatchesMarket ? positionQuantity : normalMaxSize;
  const sizePercentage = sizeToPercentage({ size: numericSize, maxSize });
  const orderNotional = Number.isFinite(executionPrice) && executionPrice > 0 ? numericSize * executionPrice : 0;
  const estimatedMargin = orderNotional / leverage;
  const estimatedFee = orderNotional * 0.00035;
  const estimatedSlippage = orderType === "Market" ? 0.08 : 0;
  const maximumSlippage = 0.5;
  const liquidationMove = Math.max(2.5, 92 / leverage);
  const liquidationReference = Number.isFinite(executionPrice) && executionPrice > 0 ? executionPrice : market.price;
  const liquidationPrice = liquidationReference * (side === "Long" ? 1 - liquidationMove / 100 : 1 + liquidationMove / 100);
  // Account summary for the DTF's venue account. Preview: derived from the DTF's demo margin.
  const portfolioValue = Math.max(0, configuredMargin + pnl);
  const maintenanceMargin = positionSize / (2 * Math.max(1, positionMarket.maxLeverage));
  const accountLeverage = portfolioValue > 0 ? positionSize / portfolioValue : 0;
  const orderExposure = portfolioValue > 0 ? orderNotional / portfolioValue : 0;
  const venue = venueOf(farm);
  const displayedSize = sizeUnit === "base"
    ? size
    : size && Number.isFinite(executionPrice) && executionPrice > 0
      ? (numericSize * executionPrice).toFixed(2)
      : "";

  function formatQuantity(value: number) {
    if (!Number.isFinite(value) || value <= 0) return "";
    return value.toFixed(market.quantityPrecision).replace(/\.?0+$/, "");
  }

  function setOrderSizeInput(next: string) {
    if (!next) {
      setSize("");
      setOrderError("");
      return;
    }
    if (sizeUnit === "base") setSize(next);
    else if (Number.isFinite(executionPrice) && executionPrice > 0) setSize(formatQuantity(Number(next) / executionPrice));
    setOrderError("");
  }

  function setSizeFromPercentage(nextPercentage: number) {
    const nextSize = percentageToSize({
      percentage: Math.min(100, Math.max(0, nextPercentage)),
      maxSize,
      precision: market.quantityPrecision,
    });
    setSize(formatQuantity(nextSize));
    setOrderError("");
  }

  function updateLeverage(nextLeverage: number) {
    const next = Math.min(market.maxLeverage, Math.max(1, nextLeverage));
    setLeverage(next);
  }

  function selectMarket(nextMarket: PerpetualMarket) {
    setSelectedPair(marketPair(nextMarket));
    setLimitPrice("");
    setOrderError("");
    setSize("");
    setSizeUnit("base");
    setReduceOnly(false);
    setMarketPickerOpen(false);
  }

  function placeOrder(requestedSide: "Long" | "Short" = side) {
    if (isSubmittingOrder) return;
    if (!Number.isFinite(numericSize) || numericSize <= 0) {
      setOrderError("Enter a position size greater than zero.");
      return;
    }
    if (numericSize < market.minQuantity) {
      setOrderError(`Minimum order size is ${market.minQuantity} ${base}.`);
      return;
    }
    if (numericSize > maxSize + 10 ** -(market.quantityPrecision + 1)) {
      setOrderError(reduceOnly ? "Reduce-only size cannot exceed the open position." : "Size exceeds the currently available buying power.");
      return;
    }
    if (orderType === "Limit" && (!Number.isFinite(executionPrice) || executionPrice <= 0)) {
      setOrderError("Enter a valid limit price.");
      return;
    }
    if (orderType === "Limit") {
      const crosses = requestedSide === "Long" ? executionPrice >= market.price : executionPrice <= market.price;
      if (timeInForce === "ALO" && crosses) {
        setOrderError("A post-only (ALO) order can't match right away. Move the limit price away from the market.");
        return;
      }
      if (timeInForce === "IOC" && !crosses) {
        setOrderError("An IOC order cancels if it can't fill now. Set the limit price at or through the market.");
        return;
      }
    }
    const tp = Number(takeProfit);
    const sl = Number(stopLoss);
    if (tpslOpen && !reduceOnly) {
      if (takeProfit && !(tp > 0 && (requestedSide === "Long" ? tp > executionPrice : tp < executionPrice))) {
        setOrderError(`Take profit must be ${requestedSide === "Long" ? "above" : "below"} the entry price.`);
        return;
      }
      if (stopLoss && !(sl > 0 && (requestedSide === "Long" ? sl < executionPrice : sl > executionPrice))) {
        setOrderError(`Stop loss must be ${requestedSide === "Long" ? "below" : "above"} the entry price.`);
        return;
      }
    }
    setOrderError("");
    setIsSubmittingOrder(true);
    const order = {
      orderType,
      side: requestedSide,
      asset: base,
      quote,
      size: numericSize,
      price: executionPrice,
      reduceOnly,
      farmId: farm!.id,
    } as const;
    const toastId = app.orderToast.start(order, "sending");
    window.setTimeout(() => {
      try {
        const updated = placeDemoOrder(farm!, {
        side: requestedSide,
        type: orderType,
        size: orderNotional,
        leverage,
        price: executionPrice,
        market,
        quantity: numericSize,
        reduceOnly,
      });
        if (tpslOpen && !reduceOnly) {
          updated.values = { ...updated.values, demoTakeProfit: takeProfit ? tp : "", demoStopLoss: stopLoss ? sl : "" };
        }
        app.saveFarm(updated);
        app.orderToast.update(toastId, {
          status: "filled",
          avgPrice: executionPrice,
          remaining: Number(updated.values.demoTradeQuantity || 0),
        });
        setSize("");
        setTakeProfit("");
        setStopLoss("");
        setOrderError("");
      } catch (error) {
        app.orderToast.update(toastId, { status: "rejected", rawError: error });
      } finally {
        setIsSubmittingOrder(false);
      }
    }, 900);
  }

  return (
    <div className="trading-workspace">
      <section className="trade-market-header">
        <div className="trade-pair-title">
          <button className="market-picker-trigger" aria-label="Open markets" aria-expanded={marketPickerOpen} onClick={() => setMarketPickerOpen(true)}>
            <Menu size={20} />
          </button>
          <span className="pair-icons">
            <AssetIcon symbol={base} size={38} />
          </span>
          <div>
            <h1>{pair}</h1>
            <span>{perpetualTokenNames[base] || base}</span>
          </div>
        </div>
        <div className="trade-market-stat trade-price-stat">
          <span>Market price</span>
          <strong className={market.change > 0 ? "positive" : market.change < 0 ? "warning-text" : ""}>{formattedPrice}</strong>
        </div>
        <div className="trade-market-stat"><span>24h change</span><strong className={market.change >= 0 ? "positive" : "warning-text"}>{market.change >= 0 ? "+" : ""}{market.change}%</strong></div>
        <div className="trade-market-stat"><span>24h volume</span><strong>{market.volume}</strong></div>
        <div className="trade-market-stat"><span>Open interest</span><strong>{market.openInterest}</strong></div>
        <div className="trade-market-stat funding-countdown"><span>Funding / countdown</span><strong>{market.funding}% <em>/ {fundingCountdown}</em></strong></div>
      </section>

      {marketPickerOpen && (
        <div className="market-picker-backdrop" role="presentation" onMouseDown={() => setMarketPickerOpen(false)}>
          <section className="market-picker-drawer" role="dialog" aria-modal="true" aria-label="Perpetual markets" onMouseDown={(event) => event.stopPropagation()}>
            <div className="market-picker-header">
              <div><strong>Perpetual markets</strong><span>{formatCount(perpetualMarkets.length)} pairs</span></div>
              <button className="icon-button" aria-label="Close markets" onClick={() => setMarketPickerOpen(false)}><X size={18} /></button>
            </div>
            <div className="market-picker-tools">
              <label className="market-search">
                <Search size={15} />
                <input aria-label="Search market pairs" placeholder="Search token or pair" value={marketQuery} onChange={(event) => setMarketQuery(event.target.value)} autoFocus />
                {marketQuery && <button aria-label="Clear market search" onClick={() => setMarketQuery("")}><X size={13} /></button>}
              </label>
              <div className="market-group-tabs">
                {(["All", "Major", "Alt"] as const).map((group) => <button key={group} className={marketGroup === group ? "active" : ""} onClick={() => setMarketGroup(group)}>{group}</button>)}
              </div>
            </div>
            <div className="market-picker-table-wrap">
              <table className="market-picker-table">
                <thead><tr><th>Token</th><th>Price</th><th>24h change</th><th>24h volume</th></tr></thead>
                <tbody>
                  {filteredMarkets.map((item) => {
                    const itemPair = marketPair(item);
                    const itemPrecision = item.price > 10_000 ? 0 : item.price < 1 ? 3 : 2;
                    return <tr key={itemPair} className={itemPair === pair ? "active" : ""} onClick={() => selectMarket(item)}>
                      <td><AssetIcon symbol={item.base} size={28} /><span><strong>{itemPair}</strong><small>{perpetualTokenNames[item.base] || item.base}</small></span></td>
                      <td>{item.price.toLocaleString(undefined, { maximumFractionDigits: itemPrecision })}</td>
                      <td className={item.change >= 0 ? "positive" : "warning-text"}>{item.change >= 0 ? "+" : ""}{item.change}%</td>
                      <td>{item.volume}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              {!filteredMarkets.length && <div className="market-empty"><Search size={20} /><strong>No matching pair</strong><span>Try BTC, ETH, USDC, or USDT.</span></div>}
            </div>
          </section>
        </div>
      )}

      <div className="trade-grid">
        <main className="trade-center-column">
          <section className="trade-panel trade-chart-panel">
            <PerpTradingChart points={chartPoints} pair={pair} timeframe={timeframe} precision={precision} onTimeframeChange={setTimeframe} />
          </section>

          <section className="trade-panel orderbook-panel">
            <div className="orderbook-tabs">
              <div>
                <button className={orderBookTab === "book" ? "active" : ""} onClick={() => setOrderBookTab("book")}>Order book</button>
                <button className={orderBookTab === "trades" ? "active" : ""} onClick={() => setOrderBookTab("trades")}>Recent trades</button>
              </div>
            </div>
            {orderBookTab === "book" ? (
              <>
                <div className="orderbook-view-caption">
                  <div className="orderbook-view-controls" aria-label="Order book side filter">
                    <button className={orderBookView === "both" ? "active" : ""} aria-label="Show buy and sell orders" onClick={() => setOrderBookView("both")}><i className="depth-icon both"><b /><b /><b /></i></button>
                    <button className={orderBookView === "bids" ? "active" : ""} aria-label="Show buy orders only" onClick={() => setOrderBookView("bids")}><i className="depth-icon bids"><b /><b /><b /></i></button>
                    <button className={orderBookView === "asks" ? "active" : ""} aria-label="Show sell orders only" onClick={() => setOrderBookView("asks")}><i className="depth-icon asks"><b /><b /><b /></i></button>
                  </div>
                  <label className="orderbook-tick-select"><select aria-label="Order book price increment" defaultValue="0.01"><option>0.01</option><option>0.1</option><option>1</option></select><ChevronDown size={12} /></label>
                </div>
                <div className="orderbook-columns"><span>Price ({quote})</span><span>Qty ({base})</span><span>Total ({base})</span></div>
                {orderBookView !== "bids" && asks.slice(-bookLevels).map((row) => <OrderBookRow key={`ask-${row.price}`} row={row} side="ask" precision={precision} />)}
                {orderBookView === "both" && <div className="orderbook-mid"><strong>{formattedPrice}</strong><span><TrendUp size={13} /> mark</span></div>}
                {orderBookView !== "asks" && bids.slice(0, bookLevels).map((row) => <OrderBookRow key={`bid-${row.price}`} row={row} side="bid" precision={precision} />)}
                <div className="orderbook-ratio"><span><b>B</b> 56%</span><i /><span>44% <b>S</b></span></div>
              </>
            ) : (
              <div className="recent-trades-list">
                <div className="recent-trades-head"><span>Price ({quote})</span><span>Size ({base})</span><span>Time</span></div>
                {recentTrades.map((trade, index) => <div className={`recent-trade ${trade.side}`} key={`${trade.time}-${index}`}><strong>{trade.price.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision })}</strong><span>{trade.size.toFixed(2)}</span><time>{trade.time}</time></div>)}
              </div>
            )}
          </section>
        </main>

        <aside className="trade-panel order-ticket">
          <div className="order-context-bar">
            <div className="order-context-actions" aria-label="Order account settings">
              <button type="button" aria-label={`Margin mode, ${marginMode}`} onClick={() => { setPendingMarginMode(marginMode); setTradeSettingsPanel("margin"); }}>{marginMode} <ChevronDown size={11} weight="bold" /></button>
              <button type="button" aria-label={`Adjust leverage, currently ${leverage}×`} onClick={() => setTradeSettingsPanel("leverage")}>{leverage}× <ChevronDown size={11} weight="bold" /></button>
              <button type="button" aria-label={`Account type, ${accountType}`} onClick={() => { setPendingAccountType(accountType); setTradeSettingsPanel("account"); }}>{accountType === "Portfolio Margin" ? "Portfolio" : accountType} <ChevronDown size={11} weight="bold" /></button>
            </div>
          </div>

          <div className="order-step-body">
              <div className="tabs order-type-tabs">
                {(["Market", "Limit"] as const).map((item) => <button key={item} className={orderType === item ? "active" : ""} onClick={() => {
                  setOrderType(item);
                }}>{item}</button>)}
              </div>
              {/* One line, like the DTF deposit pad: what you can trade with (left) and what you hold (right). */}
              <div className="trade-balance-line" aria-label="Trading capacity">
                <Tip tip={`Margin free to trade on ${venue}`}>
                  <span className="trade-balance-item">
                    <Wallet size={15} aria-hidden="true" />
                    <span className="sr-only">Available to trade:</span>
                    {availableNotional.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {quote}
                  </span>
                </Tip>
                <Tip tip={`Your open ${base} position · tap to switch units`}>
                  <button type="button" className="trade-balance-item position-value-toggle" aria-label={`Current position. Show in ${positionDisplay === "base" ? quote : base}`} onClick={() => setPositionDisplay((value) => value === "base" ? "quote" : "base")}>
                    <Briefcase size={15} aria-hidden="true" />
                    {positionDisplay === "base" ? `${(positionMatchesMarket ? positionQuantity : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, market.quantityPrecision) })} ${base}` : `${(positionMatchesMarket ? positionSize : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quote}`}
                    <ArrowsDownUp size={11} aria-hidden="true" />
                  </button>
                </Tip>
              </div>
              {orderType === "Limit" && (
                <div className="limit-price-row">
                  <label className="field"><span>Limit price ({quote})</span><div className="input-wrap"><input aria-label="Limit price" type="number" min="0" placeholder={formattedPrice} value={limitPrice} onChange={(event) => setLimitPrice(event.target.value)} /><button type="button" className="limit-mid" onClick={() => setLimitPrice(String(market.price))}>Mid</button></div></label>
                  <label className="field limit-tif"><span>Time in force</span><div className="limit-tif-wrap"><select aria-label="Time in force" value={timeInForce} onChange={(event) => setTimeInForce(event.target.value as "GTC" | "IOC" | "ALO")}><option value="GTC">GTC</option><option value="IOC">IOC</option><option value="ALO">ALO</option></select><ChevronDown size={12} /></div></label>
                </div>
              )}
              <label className="field size-field"><div className="input-wrap size-input-wrap"><span className="size-input-label">Size</span><input aria-label="Size" type="number" min="0" step={sizeUnit === "base" ? 10 ** -market.quantityPrecision : .01} placeholder="0" value={displayedSize} onChange={(event) => setOrderSizeInput(event.target.value)} /><span className="size-unit-control"><span>{sizeUnit === "base" ? base : quote}</span><button type="button" className="size-unit-toggle" aria-label={`Enter size in ${sizeUnit === "base" ? quote : base}`} onClick={() => setSizeUnit((value) => value === "base" ? "quote" : "base")}><ArrowsDownUp size={12} /></button></span></div></label>
              <PositionSizeSlider value={sizePercentage} onChange={setSizeFromPercentage} disabled={maxSize <= 0 || (orderType === "Limit" && (!Number.isFinite(executionPrice) || executionPrice <= 0))} />
              <label className={`reduce-only-checkbox ${!positionMatchesMarket ? "disabled" : ""}`} title={positionMatchesMarket ? `Close up to ${formatQuantity(positionQuantity)} ${base}` : `No open ${pair} position`}>
                <input type="checkbox" checked={reduceOnly} disabled={!positionMatchesMarket} onChange={(event) => {
                  const next = event.target.checked;
                  setReduceOnly(next);
                  if (next) setSide(positionSide === "Long" ? "Short" : "Long");
                  if (next && numericSize > positionQuantity) setSize(formatQuantity(positionQuantity));
                }} />
                <span>Reduce only</span>
              </label>
              <label className={`reduce-only-checkbox ${reduceOnly ? "disabled" : ""}`}>
                <input type="checkbox" checked={tpslOpen && !reduceOnly} disabled={reduceOnly} onChange={(event) => setTpslOpen(event.target.checked)} />
                <span>Take profit / Stop loss</span>
              </label>
              {tpslOpen && !reduceOnly && (
                <div className="tpsl-fields">
                  <label className="field"><span>Take profit</span><div className="input-wrap"><input aria-label="Take profit price" type="number" min="0" placeholder="Price" value={takeProfit} onChange={(event) => setTakeProfit(event.target.value)} /><small>{quote}</small></div></label>
                  <label className="field"><span>Stop loss</span><div className="input-wrap"><input aria-label="Stop loss price" type="number" min="0" placeholder="Price" value={stopLoss} onChange={(event) => setStopLoss(event.target.value)} /><small>{quote}</small></div></label>
                </div>
              )}
              {configuredMargin <= 0 && (
                <Notice tone="warning">Trading opens once {venue} has collateral. <Link href={farmBridgeHref(farm.id)}>Bridge assets to {venue}</Link> first.</Notice>
              )}
              {orderError && <p className="field-error" role="alert">{orderError}</p>}
              <div className="trade-submit-grid">
                <button className="button trade-submit long" disabled={isSubmittingOrder || (reduceOnly && positionSide !== "Short")} onClick={() => { setSide("Long"); placeOrder("Long"); }}>
                  {isSubmittingOrder && side === "Long" ? "Placing…" : `Long ${base}`}
                </button>
                <button className="button trade-submit short" disabled={isSubmittingOrder || (reduceOnly && positionSide !== "Long")} onClick={() => { setSide("Short"); placeOrder("Short"); }}>
                  {isSubmittingOrder && side === "Short" ? "Placing…" : `Short ${base}`}
                </button>
              </div>
              <div className="trade-order-summary compact pre-submit-metrics">
                <TradeMetricRow label="Liquidation price" value={numericSize > 0 ? `${liquidationPrice.toLocaleString(undefined, { maximumFractionDigits: precision })} ${quote}` : "—"} help="Estimated price where the position could be liquidated based on the selected side and leverage." />
                <TradeMetricRow label="Order value" value={`${orderNotional.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quote}`} help="Total notional value of this order at its expected execution price." />
                <TradeMetricRow label="Margin required" value={`${estimatedMargin.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quote}`} help="Collateral reserved for this order after applying the selected leverage." />
                <TradeMetricRow label="Order exposure" value={orderExposure > 0 ? `${orderExposure.toFixed(2)}×` : "—"} tone={orderExposure > market.maxLeverage ? "warning-text" : undefined} help="Order value as a multiple of the account's portfolio value." />
                <TradeMetricRow label="Max leverage" value={`${market.maxLeverage}×`} help={`The most leverage ${venue} allows on ${pair}.`} />
                <TradeMetricRow label="Slippage" value={orderType === "Market" ? `Est ${estimatedSlippage.toFixed(2)}% / Max ${maximumSlippage.toFixed(2)}%` : "Limit price"} help="Expected price movement on execution, and the most this order allows. Limit orders fill at your price or better." />
                <TradeMetricRow label="Fees (maker/taker)" value="0.0150% / 0.0350%" help="Maker fees apply when an order adds liquidity. Taker fees apply when it executes against resting liquidity." />
                <TradeMetricRow label="Trading limit" value="No limit" help="No per-order cap is set for this DTF beyond available margin." />
                <TradeMetricRow label="Network fee" value={MISSING} help="Orders are placed on the execution venue and do not need a wallet transaction, so there is no network fee." />
              </div>
              <section className="trade-account-summary" aria-labelledby="trade-account-title">
                <h3 id="trade-account-title">Account summary <Badge tone="neutral">Preview</Badge></h3>
                <div className="trade-order-summary compact">
                  <TradeMetricRow label="Portfolio value" value={`$${portfolioValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} help={`Collateral on ${venue} plus unrealized PnL.`} />
                  <TradeMetricRow label="Unrealized PnL" value={`${pnl >= 0 ? "+" : "-"}$${Math.abs(pnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone={pnl > 0 ? "positive" : pnl < 0 ? "warning-text" : undefined} help="Profit or loss on open positions at the current mark price." />
                  <TradeMetricRow label="Maintenance margin" value={`$${maintenanceMargin.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} help="The margin open positions need to avoid liquidation." />
                  <TradeMetricRow label="Account leverage" value={`${accountLeverage.toFixed(2)}×`} help="Open position value divided by portfolio value." />
                </div>
              </section>
          </div>
        </aside>
      </div>

      <section className="trade-panel trading-activity-panel" id="trading-activity">
        <div className="trading-activity-tabs" role="tablist" aria-label="Trading activity">
          {([
            ["positions", `Positions (${positionSize ? 1 : 0})`],
            ["open", `Open orders (${openOrders.length})`],
            ["trades", `Trade history (${activityOrders.length})`],
            ["orders", `Order history (${activityOrders.length})`],
          ] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={activityTab === value} className={activityTab === value ? "active" : ""} onClick={() => setActivityTab(value)}>{label}</button>)}
          <Link className="text-link" href={farmDetailHref(farm.id)}>View DTF details</Link>
        </div>
        <div className="trading-activity-table-wrap">
          {activityTab === "positions" && (
            <table className="trading-activity-table positions-activity-table">
              <thead><tr><th>Market</th><th>Side</th><th>Size</th><th>Entry price</th><th>Mark price</th><th>Leverage</th><th>Unrealized PnL</th><th>TP / SL</th></tr></thead>
              <tbody>{positionSize ? <tr><td><strong>{positionPair}</strong></td><td className={positionSide === "Long" ? "positive" : "warning-text"}>{positionSide}</td><td>{positionQuantity.toLocaleString(undefined, { maximumFractionDigits: positionMarket.quantityPrecision })} {positionMarket.base}<small>{positionSize.toLocaleString(undefined, { maximumFractionDigits: 2 })} {positionQuote}</small></td><td>{entryPrice.toLocaleString()}</td><td>{positionMarket.price.toLocaleString()}</td><td>{positionLeverage}×</td><td className={pnl >= 0 ? "positive" : "warning-text"}>{pnl >= 0 ? "+" : ""}{pnl.toFixed(2)} {positionQuote}</td><td>{Number(farm.values.demoTakeProfit) ? Number(farm.values.demoTakeProfit).toLocaleString() : "—"} / {Number(farm.values.demoStopLoss) ? Number(farm.values.demoStopLoss).toLocaleString() : "—"}</td></tr> : <tr className="activity-empty-row"><td colSpan={8}>No open position.</td></tr>}</tbody>
            </table>
          )}
          {activityTab === "open" && (
            <table className="trading-activity-table">
              <thead><tr><th>Market</th><th>Side</th><th>Price</th><th>Original size</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>{openOrders.map((order) => <tr key={order.id}><td><strong>{order.pair}</strong></td><td>{order.side}</td><td>{order.price.toLocaleString(undefined, { maximumFractionDigits: precision })}</td><td>{order.size.toLocaleString()} {base}</td><td><span className="order-status open">Open</span></td><td>{order.updated}</td></tr>)}</tbody>
            </table>
          )}
          {activityTab === "trades" && (
            <table className="trading-activity-table">
              <thead><tr><th>Market</th><th>Direction</th><th>Fill price</th><th>Size</th><th>Fee</th><th>Closed PnL</th><th>Time</th></tr></thead>
              <tbody>{activityOrders.map((order, index) => <tr key={order.id}><td><strong>{order.pair}</strong></td><td>{order.side === "Long" ? "Open Long" : "Open Short"}</td><td>{order.price.toLocaleString(undefined, { maximumFractionDigits: precision })}</td><td>{Number(order.quantity || 0).toLocaleString()} {order.base}</td><td>{order.fee.toFixed(4)} {order.quote}</td><td className={index === 0 ? "warning-text" : "positive"}>{index === 0 ? "-0.0076" : "0.00"} {order.quote}</td><td>{new Date(order.filledAt).toLocaleString()}</td></tr>)}</tbody>
            </table>
          )}
          {activityTab === "orders" && (
            <table className="trading-activity-table">
              <thead><tr><th>Market</th><th>Side</th><th>Price</th><th>Original size</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>{activityOrders.map((order) => <tr key={order.id}><td><strong>{order.pair}</strong></td><td>{order.side === "Long" ? "Buy" : "Sell"}</td><td>{order.price.toLocaleString(undefined, { maximumFractionDigits: precision })}</td><td>{Number(order.quantity || 0).toLocaleString()} {order.base}</td><td><span className="order-status filled">Filled</span></td><td>{new Date(order.filledAt).toLocaleString()}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </section>

      {tradeSettingsPanel && (
        <div className="trade-settings-layer">
          <button className="trade-settings-backdrop" aria-label="Close order settings" onClick={() => setTradeSettingsPanel(null)} />
          <aside className="trade-settings-drawer" role="dialog" aria-modal="true" aria-labelledby="trade-settings-title">
            <div className="trade-settings-header">
              <div>
                <span className="eyebrow">ORDER SETTINGS</span>
                <h2 id="trade-settings-title">
                  {tradeSettingsPanel === "margin" ? `${pair} margin mode` : tradeSettingsPanel === "leverage" ? "Adjust leverage" : "Account type"}
                </h2>
              </div>
              <button type="button" aria-label="Close order settings" onClick={() => setTradeSettingsPanel(null)}><X size={18} /></button>
            </div>

            {tradeSettingsPanel === "margin" && (
              <div className="trade-settings-content">
                <p>Choose how collateral supports this {pair} position. This setting applies to the order you are building.</p>
                <div className="account-type-options margin-mode-options" role="radiogroup" aria-label="Margin mode">
                  <button type="button" role="radio" aria-checked={pendingMarginMode === "Cross"} className={pendingMarginMode === "Cross" ? "active" : ""} onClick={() => setPendingMarginMode("Cross")}>
                    <span><strong>Cross</strong><small>Share available margin across open positions. Losses can use more of the DTF account balance before liquidation.</small></span><i>{pendingMarginMode === "Cross" && <Check size={13} weight="bold" />}</i>
                  </button>
                  <button type="button" role="radio" aria-checked={pendingMarginMode === "Isolated"} className={pendingMarginMode === "Isolated" ? "active" : ""} onClick={() => setPendingMarginMode("Isolated")}>
                    <span><strong>Isolated</strong><small>Limit risk to margin assigned to this position. Additional margin can be added or removed independently.</small></span><i>{pendingMarginMode === "Isolated" && <Check size={13} weight="bold" />}</i>
                  </button>
                </div>
                <div className="trade-settings-facts">
                  <div><span>Available margin</span><strong>{availableMargin.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote}</strong></div>
                  <div><span>Margin in use</span><strong>{marginInUse.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote}</strong></div>
                </div>
                <button className="button full" type="button" onClick={() => { setMarginMode(pendingMarginMode); setTradeSettingsPanel(null); }}>Apply margin mode</button>
              </div>
            )}

            {tradeSettingsPanel === "leverage" && (
              <div className="trade-settings-content">
                <p>Control the leverage used for {pair}. The maximum available leverage for this market is {market.maxLeverage}×.</p>
                <div className="leverage-display"><span>Selected leverage</span><strong>{leverage}×</strong><small>Available to trade ${availableNotional.toLocaleString(undefined, { maximumFractionDigits: 2 })}</small></div>
                <div className="leverage-quick-actions">
                  {Array.from(new Set([1, 2, 5, 10, market.maxLeverage])).filter((value) => value <= market.maxLeverage).map((value) => (
                    <button type="button" key={value} className={leverage === value ? "active" : ""} onClick={() => updateLeverage(value)}>{value}×</button>
                  ))}
                </div>
                <label className="drawer-leverage-slider">
                  <span>Leverage</span>
                  <div className="drawer-leverage-control"><input aria-label="Trade leverage" type="range" min="1" max={market.maxLeverage} step="0.5" value={leverage} onChange={(event) => updateLeverage(Number(event.target.value))} /><label><input aria-label="Leverage value" type="number" min="1" max={market.maxLeverage} step="0.5" value={leverage} onChange={(event) => updateLeverage(Number(event.target.value))} /><span>×</span></label></div>
                  <div><small>1×</small><small>{market.maxLeverage}×</small></div>
                </label>
                <Notice tone="danger">Higher leverage increases buying power and liquidation risk. Your liquidation buffer becomes smaller as leverage increases.</Notice>
                <button className="button full" type="button" onClick={() => setTradeSettingsPanel(null)}>Apply leverage</button>
              </div>
            )}

            {tradeSettingsPanel === "account" && (
              <div className="trade-settings-content">
                <p>Choose how this trading account groups collateral and risk.</p>
                <div className="account-type-options" role="radiogroup" aria-label="Trading account type">
                  <button type="button" role="radio" aria-checked={pendingAccountType === "Unified"} className={pendingAccountType === "Unified" ? "active" : ""} onClick={() => setPendingAccountType("Unified")}>
                    <span><strong>Unified Account <em>Recommended</em></strong><small>Keep each collateral asset in a separate balance. Perpetual positions use their settlement asset as collateral, shared across positions with the same collateral.</small></span><i>{pendingAccountType === "Unified" && <Check size={13} weight="bold" />}</i>
                  </button>
                  <button type="button" role="radio" aria-checked={pendingAccountType === "Portfolio Margin"} className={pendingAccountType === "Portfolio Margin" ? "active" : ""} onClick={() => setPendingAccountType("Portfolio Margin")}>
                    <span><strong>Portfolio Margin</strong><small>Evaluate eligible spot and perpetual positions together for capital-efficient margin and portfolio-level risk offsets.</small></span><i>{pendingAccountType === "Portfolio Margin" && <Check size={13} weight="bold" />}</i>
                  </button>
                  <button type="button" role="radio" aria-checked={pendingAccountType === "Manual"} className={pendingAccountType === "Manual" ? "active" : ""} onClick={() => setPendingAccountType("Manual")}>
                    <span><strong>Manual</strong><small>Keep venue balances and margin settings separate. Best suited to automated traders managing collateral directly.</small></span><i>{pendingAccountType === "Manual" && <Check size={13} weight="bold" />}</i>
                  </button>
                </div>
                {pendingAccountType === "Portfolio Margin" && <Notice tone="danger">Portfolio Margin is an advanced mode. Eligibility and collateral requirements depend on the connected execution venue.</Notice>}
                <button className="button full" type="button" onClick={() => { setAccountType(pendingAccountType); setTradeSettingsPanel(null); }}>Save account type</button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function TradeMetricRow({ label, value, help, tone }: { label: string; value: string; help: string; tone?: string }) {
  return (
    <div>
      <span className="trade-metric-help" tabIndex={0} aria-label={`${label}. ${help}`}>
        {label}
        <span role="tooltip">{help}</span>
      </span>
      <strong className={tone}>{value}</strong>
    </div>
  );
}

function PositionSizeSlider({ value, onChange, disabled }: { value: number; onChange: (value: number) => void; disabled?: boolean }) {
  const safeValue = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const marks = [0, 25, 50, 100];
  return (
    <div className={`position-size-slider ${disabled ? "disabled" : ""}`} style={{ "--size-fill": `${safeValue}%` } as CSSProperties}>
      <div className="position-size-slider-track">
        <input
          aria-label="Position size percentage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(safeValue)}
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={safeValue}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="position-slider-value">{Math.round(safeValue)}%</span>
        {marks.map((mark) => <i key={mark} style={{ left: `${mark}%` }} />)}
      </div>
    </div>
  );
}

function OrderBookRow({
  row,
  side,
  precision,
}: {
  row: { price: number; size: number; total: number };
  side: "ask" | "bid";
  precision: number;
}) {
  return (
    <div className={`orderbook-row ${side}`}>
      <i style={{ width: `${Math.min(94, row.total)}%` }} />
      <strong>{row.price.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision })}</strong>
      <span>{row.size.toFixed(2)}</span>
      <span>{row.total.toFixed(2)}</span>
    </div>
  );
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function Analytics({ network }: { network: string }) {
  const app = useApp();
  const { rows, summary } = useManagerData(network);
  const [scenario, setScenario] = useState<Scenario>("Base");
  const [days, setDays] = useState(90);
  const live = rows.filter((row) => row.live);
  const tvlOf = (row: ManagerRow) => row.tvl ?? 0;
  const apy = summary.aum
    ? live.reduce((sum, row) => sum + (row.dtf.apy7d ?? 0) * tvlOf(row), 0) / summary.aum
    : 0;
  const grossYield = live.reduce((sum, row) => sum + tvlOf(row) * ((row.dtf.apy7d ?? 0) / 100), 0);
  const managementFees = live.reduce((sum, row) => sum + tvlOf(row) * (row.dtf.managementFee / 100), 0);
  const performanceFees = live.reduce(
    (sum, row) => sum + Math.max(0, tvlOf(row) * ((row.dtf.apy7d ?? 0) / 100)) * (row.dtf.performanceFee / 100),
    0,
  );
  const netYield = Math.max(0, grossYield - managementFees - performanceFees);
  const barWidth = (value: number) => `${grossYield > 0 ? Math.max(2, Math.min(100, (value / grossYield) * 100)) : 0}%`;
  const result = simulate(
    { ...templates[0].defaults, assumedApr: apy },
    "INDEX",
    scenario,
    days,
  );
  function exportCsv() {
    downloadCsv("dexponent-analytics.csv", [
      ["DTF", "Strategy", "Network", "Status", "NAV (USD)", "Return (%)", "Return basis", "Net flows 30D (USD)", "Fees earned est. (USD)", "Largest subscriber (% of NAV)"],
      ...rows.map((row) => [
        row.farm.name,
        row.farm.type,
        row.farm.network,
        statusLabel(row.farm.status),
        row.tvl === null ? "" : row.tvl.toFixed(2),
        row.ret.value === null ? "" : row.ret.value.toFixed(2),
        row.ret.label,
        row.netFlows30d === null ? "" : row.netFlows30d.toFixed(2),
        row.feesEarned.toFixed(2),
        row.topDepositorPct === null ? "" : row.topDepositorPct.toFixed(2),
      ]),
    ]);
    app.toast("Analytics exported");
  }
  return (
    <>
      <PageHeading
        title="Analytics"
        action={
          <button className="button" onClick={exportCsv} disabled={!rows.length}>
            <ArrowDownToLine size={16} />
            Export CSV
          </button>
        }
      />
      <div className="overview-metrics">
        <Metric
          label={<LabelTip label="NAV">Net asset value across your live DTFs.</LabelTip>}
          value={formatUsdCompact(live.length ? summary.aum : null)}
        />
        <Metric
          label={<LabelTip label="Weighted return">NAV-weighted return after fees. Uses return since launch for DTFs under 90 days old and APY after that.</LabelTip>}
          value={formatSignedPct(summary.weightedReturn)}
          tone={toneOf(summary.weightedReturn)}
        />
        <Metric
          label={<LabelTip label="Net flows · 30D">Subscriber deposits minus withdrawals over the last 30 days.</LabelTip>}
          value={formatSignedUsd(live.length ? summary.netFlows30d : 0, true)}
          tone={toneOf(live.length ? summary.netFlows30d : 0)}
        />
        <Metric
          label={<LabelTip label="Fees earned">Estimated performance, management, entry and exit fees since launch. Not yet claimed.</LabelTip>}
          value={formatUsdCompact(live.length ? summary.feesEarned : 0)}
          caption="est."
        />
      </div>
      <section className="panel cost-panel">
        <div className="cost-panel-copy">
          <h3>Fee breakdown</h3>
          <p>Estimated annual fees at current NAV</p>
        </div>
        <div className="cost-rows">
          <div>
            <span>Management fees</span>
            <AnimatedValue value={formatUsdCompact(managementFees)} />
            <i style={{ width: barWidth(managementFees) }} />
          </div>
          <div>
            <span>Performance fees</span>
            <AnimatedValue value={formatUsdCompact(performanceFees)} />
            <i style={{ width: barWidth(performanceFees) }} />
          </div>
          <div>
            <span>Net yield to subscribers</span>
            <AnimatedValue className="positive" value={formatUsdCompact(netYield)} />
            <i className="positive-bar" style={{ width: barWidth(netYield) }} />
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>Scenario analysis</h3>
            <p>$10,000 at your weighted APY of {formatPct(apy)}</p>
          </div>
        </div>
        <div className="simulation-controls">
          <div className="segmented" role="group" aria-label="Scenario">
            {(["Bull", "Base", "Bear", "Stress"] as Scenario[]).map((s) => (
              <button
                className={scenario === s ? "active" : ""}
                aria-pressed={scenario === s}
                key={s}
                onClick={() => setScenario(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Scenario horizon">
            {[30, 90, 365].map((d) => (
              <button
                key={d}
                className={days === d ? "active" : ""}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
              >
                {d === 365 ? "1Y" : `${d}D`}
              </button>
            ))}
          </div>
        </div>
        <PerformanceChart points={result.points} label="Scenario value" />
        <div className="simulation-metrics">
          <Metric label="Scenario return" value={formatSignedPct(result.returnPct)} tone={toneOf(result.returnPct)} />
          <Metric label="Volatility" value={formatPct(result.volatility)} />
          <Metric label="Max drawdown" value={formatPct(result.drawdown)} />
        </div>
        <p className="table-footnote">Model output, not a forecast. Assumes 1% management and 10% performance fees; excludes gas and slippage.</p>
      </section>
      <div className="section-heading">
        <h2>By DTF</h2>
      </div>
      <div className="farm-table-wrap">
        {rows.length ? (
          <table className="farm-table analytics-table">
            <thead>
              <tr>
                <th scope="col">DTF</th>
                <th scope="col" className="numeric">NAV</th>
                <th scope="col" className="numeric">
                  <LabelTip label="Return">After fees. Return since launch for DTFs under 90 days old, APY after that.</LabelTip>
                </th>
                <th scope="col" className="numeric">Net flows · 30D</th>
                <th scope="col" className="numeric">
                  <LabelTip label="Fees earned">Estimated fees of every type since launch.</LabelTip>
                </th>
                <th scope="col" className="numeric">
                  <LabelTip label="Subscriber concentration">Largest subscriber&apos;s share of NAV.</LabelTip>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link className="farm-name" href={farmDetailHref(row.farm.id)}>
                      <span className={`icon-tile ${row.farm.type.toLowerCase()}`}>
                        {row.farm.icon ? <img src={row.farm.icon} alt="" /> : <StrategyIcon type={row.farm.type} size={18} />}
                      </span>
                      <span>
                        <strong>{row.farm.name}</strong>
                        <small>
                          <span className={`strategy-tag ${row.farm.type.toLowerCase()}`}>{row.farm.type.charAt(0) + row.farm.type.slice(1).toLowerCase()}</span>
                          <span className="network-name"><NetworkIcon network={row.farm.network} size={14} />{row.farm.network}</span>
                        </small>
                      </span>
                    </Link>
                  </td>
                  <td className="numeric">{row.live ? formatUsdCompact(row.tvl) : MISSING}</td>
                  <td className="numeric"><ReturnCell row={row} /></td>
                  <td className={`numeric ${toneOf(row.live ? row.netFlows30d : null) ?? ""}`}>{row.live ? formatSignedUsd(row.netFlows30d, true) : MISSING}</td>
                  <td className="numeric">{row.live ? formatUsdCompact(row.feesEarned) : MISSING}</td>
                  <td className="numeric">{row.live && row.topDepositorPct !== null ? formatPct(row.topDepositorPct, 1) : MISSING}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="No managed DTFs" description="Analytics appear once a DTF is live." href="/app/farms/new" />
        )}
      </div>
    </>
  );
}
function WorkspaceSettings({ tab }: { tab?: string }) {
  const app = useApp();
  const selected = tab || "general";
  return (
    <>
      <PageHeading title="Settings" />
      <div className="tabs">
        {["general", "wallet", "team", "security"].map((t) => (
          <Link
            className={selected === t ? "active" : ""}
            key={t}
            href={t === "general" ? "/app/settings" : `/app/settings/${t}`}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Link>
        ))}
      </div>
      <div className="settings-content">
        {selected === "general" && (
          <ProfileSettings />
        )}
        {selected === "wallet" && (
          <section className="panel">
            <WalletSettings />
          </section>
        )}
        {selected === "team" && (
          <section className="panel">
            <TeamSettings />
          </section>
        )}
        {selected === "security" && (
          <SecurityPanel />
        )}
      </div>
    </>
  );
}
function Resources({ onOpenSupport }: { onOpenSupport: (target?: Omit<SupportTarget, "nonce">) => void }) {
  const popular = popularIssues.map((issue) => articleById(issue.articleId)).filter((article): article is NonNullable<typeof article> => Boolean(article)).slice(0, 6);
  return (
    <>
      <PageHeading
        title="Help"
        action={
          <button className="button primary" onClick={() => onOpenSupport()}>
            <Lifebuoy size={16} /> Open help center
          </button>
        }
      />
      <section className="panel help-page">
        <div className="panel-heading">
          <h3>Common questions</h3>
        </div>
        <ul className="help-list">
          {popular.map((article) => (
            <li key={article.id}>
              <button className="help-question" onClick={() => onOpenSupport({ article: article.id })}>
                <span>
                  <strong>{article.question}</strong>
                  <small>{article.summary}</small>
                </span>
                <CaretRight size={15} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel help-page">
        <div className="panel-heading">
          <h3>Topics</h3>
        </div>
        <div className="help-topics">
          {helpCategories.map((category) => (
            <button key={category.id} className="help-topic" onClick={() => onOpenSupport({ category: category.id })}>
              <strong>{category.label}</strong>
              <small>{formatCount(articlesIn(category.id).length)} article{articlesIn(category.id).length === 1 ? "" : "s"}</small>
            </button>
          ))}
        </div>
      </section>
      <p className="muted small">
        Still stuck? <a className="text-link" href={supportMailto("Help request")}>Email support</a>
      </p>
    </>
  );
}

