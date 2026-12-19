"use client";
import { ChatCircleText, Receipt } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { POST_KINDS, POST_KIND_LABEL, profileSteps, type PostKind } from "@/domain/community";
import { formatCount } from "@/domain/format";
import { strategyHref } from "@/domain/routes";
import { transactionHistory } from "@/domain/tx-history";
import { generatedAvatar } from "@/domain/wallet-account";
import { MyPosts } from "./dtf-community";
import { usePortfolioRoles } from "./positions";
import { useIdentity } from "./profile-settings";
import { useApp } from "./provider";
import { WalletGate } from "./sign-in-gate";
import { TransactionHistory } from "./tx-history";
import { PageHeading } from "./ui";
import { PageSkeleton } from "./loaders";
import { usePosts } from "./use-posts";
import { useWithdrawals } from "./use-withdrawals";

type Tab = "feed" | "transactions";
const TABS: { id: Tab; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "transactions", label: "Transactions" },
];

/**
 * My activity: everything this subscriber has done across DTFs. The Feed lists their posts and theses
 * (filter by kind or by the DTF they wrote on); Transactions lists their deposits, withdrawals and claims.
 */
export function MyActivityPage({ network }: { network: string }) {
  const app = useApp();
  const identity = useIdentity();
  const data = usePortfolioRoles(network);
  const withdrawals = useWithdrawals();
  const { posts } = usePosts();
  const [tab, setTab] = useState<Tab>("feed");
  const [kind, setKind] = useState<PostKind | "all">("all");
  const [dtfId, setDtfId] = useState<string | undefined>();
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ feed: null, transactions: null });

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "transactions") setTab(t);
  }, []);

  const me = data.wallet?.toLowerCase() ?? "";
  const mine = useMemo(() => posts.filter((p) => p.author === me), [posts, me]);
  const kindCount = (k: PostKind | "all") => (k === "all" ? mine.length : mine.filter((p) => p.kind === k).length);
  const names = useMemo(() => new Map(data.allDtfs.map((d) => [d.id, d.name])), [data.allDtfs]);
  const where = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of mine) counts.set(p.dtfId, (counts.get(p.dtfId) ?? 0) + 1);
    return [...counts.entries()].map(([id, n]) => ({ id, n, name: names.get(id) ?? "DTF" })).sort((a, b) => b.n - a.n);
  }, [mine, names]);
  const txCount = useMemo(
    () =>
      data.connected
        ? transactionHistory(data.portfolio, withdrawals.requests, data.allDtfs, data.wallet).filter((r) => network === "All Chains" || r.network === network).length
        : 0,
    [data.connected, data.portfolio, withdrawals.requests, data.allDtfs, data.wallet, network],
  );

  if (app.ready && !app.wallet)
    return (
      <>
        <PageHeading title="My activity" description="Your posts, theses and transactions across every DTF." />
        <WalletGate title="Connect your wallet to see your activity" body="Your posts and transactions follow the wallet you deposit with." secondary={{ label: "Explore DTFs", href: "/app/strategies/" }} />
      </>
    );
  if (!data.ready) return <PageSkeleton variant="table" label="Loading your activity" />;

  const todo = app.session ? profileSteps(app.userProfile).filter((s) => s.id !== "kyc" && !s.done).length : 0;
  const choose = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "feed") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next: Tab = event.key === "Home" ? "feed" : event.key === "End" ? "transactions" : tab === "feed" ? "transactions" : "feed";
    choose(next);
    tabRefs.current[next]?.focus();
  };
  const theses = kindCount("thesis");

  return (
    <div className="ma-page">
      <PageHeading
        title="My activity"
        description="Your posts, theses and transactions across every DTF."
        action={
          <Link className="button" href="/app/positions/?view=lp">
            Positions
          </Link>
        }
      />
      <section className="ma-profile" aria-label="Your subscriber profile">
        <img className="ma-avatar" src={identity.avatar || generatedAvatar(me)} alt="" width={48} height={48} />
        <div className="ma-who">
          <strong>{identity.name}</strong>
          {todo > 0 ? (
            <Link className="profile-cta" href="/app/settings">
              Complete your profile · {todo} {todo === 1 ? "step" : "steps"} left
            </Link>
          ) : (
            <span className="muted">Subscriber</span>
          )}
        </div>
        <dl className="ma-stats">
          <div>
            <dt>Posts</dt>
            <dd>{formatCount(mine.length)}</dd>
          </div>
          <div>
            <dt>Theses</dt>
            <dd>{formatCount(theses)}</dd>
          </div>
          <div>
            <dt>DTFs written on</dt>
            <dd>{formatCount(where.length)}</dd>
          </div>
          <div>
            <dt>Transactions</dt>
            <dd>{formatCount(txCount)}</dd>
          </div>
        </dl>
      </section>

      <div className="tabs positions-tabs" role="tablist" aria-label="My activity">
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            role="tab"
            id={`ma-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="ma-panel"
            tabIndex={tab === t.id ? 0 : -1}
            className={tab === t.id ? "active" : ""}
            onClick={() => choose(t.id)}
            onKeyDown={onTabKey}
          >
            {t.id === "feed" ? <ChatCircleText size={15} aria-hidden="true" /> : <Receipt size={15} aria-hidden="true" />}
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="ma-panel" aria-labelledby={`ma-tab-${tab}`}>
        {tab === "feed" ? (
          <div className="ma-feed">
            <div className="ma-feed-main">
              <div className="dtfw-filter" role="group" aria-label="Filter posts by kind">
                {(["all", ...POST_KINDS] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                    {k === "all" ? "All" : POST_KIND_LABEL[k]} <span className="ma-count">{kindCount(k)}</span>
                  </button>
                ))}
              </div>
              <MyPosts dtfs={data.allDtfs} kind={kind} dtfId={dtfId} />
            </div>
            <aside className="ma-where" aria-labelledby="ma-where-title">
              <h2 id="ma-where-title">Where you wrote</h2>
              {where.length === 0 ? (
                <p className="muted">Posts you write on a DTF&apos;s Activity tab show up here.</p>
              ) : (
                <ul>
                  <li>
                    <button type="button" aria-pressed={!dtfId} onClick={() => setDtfId(undefined)}>
                      <span>All DTFs</span>
                      <span className="ma-count">{mine.length}</span>
                    </button>
                  </li>
                  {where.map((w) => (
                    <li key={w.id}>
                      <button type="button" aria-pressed={dtfId === w.id} onClick={() => setDtfId(dtfId === w.id ? undefined : w.id)}>
                        <span>{w.name}</span>
                        <span className="ma-count">{w.n}</span>
                      </button>
                      <Link className="ma-open" href={strategyHref(w.id) + "&tab=activity"} aria-label={`Open ${w.name} activity`}>
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        ) : (
          <TransactionHistory portfolio={data.portfolio} requests={withdrawals.requests} dtfs={data.allDtfs} wallet={data.wallet} network={network} embedded />
        )}
      </div>
    </div>
  );
}
