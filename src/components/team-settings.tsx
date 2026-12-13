"use client";
import {
  Check,
  Crown,
  Eye,
  LockKey,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
  UserCircle,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Farm } from "@/domain/strategy";
import {
  NO_LIMITS,
  ROLE_INFO,
  WINDOW_PRESETS,
  accessSentence,
  memberErrors,
  parseTeam,
  removeMember,
  saveMember,
  teamKey,
  teamsJoined,
  windowLabel,
  type ManagerLimits,
  type MemberInput,
  type TeamMember,
  type TeamRole,
} from "@/domain/team";
import { shortAddress } from "@/domain/wallets";
import { isPreviewWallet, useApp } from "./provider";
import { ConnectWalletButton } from "./sign-in-gate";
import { verifySensitive } from "./security-settings";
import { AssetIcon, Modal } from "./ui";

/**
 * Settings → Team. The connected wallet owns its team and decides who can act on its live DTFs:
 * admins (everything), managers (picked DTFs, within limits) and viewers (picked DTFs, read-only).
 * Changes are signed with the owner wallet; nothing is sent on-chain. Preview: kept in this browser.
 */

const ROLE_ICON: Record<TeamRole, typeof Crown> = { admin: ShieldCheck, manager: UserCircle, viewer: Eye };
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const isLive = (f: Farm) => f.source !== "local" && (f.status === "ACTIVE" || f.status === "PAUSED");

function readTeam(owner: string): TeamMember[] {
  try {
    return parseTeam(localStorage.getItem(teamKey(owner)));
  } catch {
    return [];
  }
}

/** Asks the owner wallet to sign the access change. The preview wallet never signs. */
async function signChange(owner: string, text: string): Promise<void> {
  if (isPreviewWallet(owner) || !window.ethereum) return;
  const hex = `0x${Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  await window.ethereum.request({ method: "personal_sign", params: [hex, owner] });
}

export function TeamSettings() {
  const app = useApp();
  const owner = app.wallet;
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [joined, setJoined] = useState<{ owner: string; member: TeamMember }[]>([]);
  const [filter, setFilter] = useState<TeamRole | "all">("all");
  const [editing, setEditing] = useState<TeamMember | "new" | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const liveDtfs = useMemo(() => app.myFarms.filter(isLive), [app.myFarms]);
  const dtfName = (id: string) => app.farms.find((f) => f.id === id)?.name || "Removed DTF";

  useEffect(() => {
    if (!owner) return;
    setMembers(readTeam(owner));
    try {
      setJoined(teamsJoined(localStorage, owner));
    } catch {
      setJoined([]);
    }
  }, [owner]);

  function persist(next: TeamMember[]) {
    setMembers(next);
    try {
      localStorage.setItem(teamKey(owner), JSON.stringify(next));
    } catch {
      app.toast("Saved for this visit only. Browser storage is unavailable.");
    }
  }

  if (!owner)
    return (
      <div className="team-gate">
        <span className="team-gate-icon" aria-hidden="true">
          <UsersThree size={22} />
        </span>
        <h3>Connect your manager wallet</h3>
        <p>Your team belongs to the wallet that owns your DTFs. Connect it to add admins, managers and viewers.</p>
        <ConnectWalletButton />
      </div>
    );

  const counts = {
    admin: members.filter((m) => m.role === "admin").length + 1,
    manager: members.filter((m) => m.role === "manager").length,
    viewer: members.filter((m) => m.role === "viewer").length,
  };
  const shown = members.filter((m) => filter === "all" || m.role === filter);

  return (
    <div className="team">
      <header className="team-head">
        <div>
          <h3>Team</h3>
          <p>Decide who can act on your DTFs. Admins get every DTF; managers and viewers only the ones you pick.</p>
        </div>
        {liveDtfs.length > 0 && (
          <button type="button" className="button primary" onClick={() => setEditing("new")}>
            <Plus size={15} /> Add member
          </button>
        )}
      </header>

      {liveDtfs.length === 0 ? (
        <div className="team-gate inline">
          <span className="team-gate-icon" aria-hidden="true">
            <LockKey size={20} />
          </span>
          <h3>Available once a DTF is live</h3>
          <p>When one of your DTFs is live you can add admins, and give managers and viewers access to the DTFs you pick.</p>
          <Link className="button primary" href="/app/farms/new/">
            Create DTF
          </Link>
        </div>
      ) : (
        <>
          <div className="team-roles" role="group" aria-label="Filter by role">
            {(["admin", "manager", "viewer"] as const).map((role) => {
              const Icon = ROLE_ICON[role];
              return (
                <button key={role} type="button" className="team-role-tile" aria-pressed={filter === role} onClick={() => setFilter((f) => (f === role ? "all" : role))}>
                  <span className={`team-role-icon ${role}`} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <span>
                    <strong>
                      {counts[role]} {ROLE_INFO[role].label}
                      {counts[role] === 1 ? "" : "s"}
                    </strong>
                    <small>{role === "admin" ? "Owner included · all DTFs" : role === "manager" ? "Trade their DTFs within limits" : "Read-only on their DTFs"}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="team-table" role="table" aria-label="Team members">
            <div className="team-tr team-th" role="row">
              <span role="columnheader">Member</span>
              <span role="columnheader">Role</span>
              <span role="columnheader">DTF access</span>
              <span role="columnheader">Trading limit</span>
              <span role="columnheader">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            {(filter === "all" || filter === "admin") && (
              <div className="team-tr owner" role="row">
                <MemberCell wallet={owner} name={app.profile.name} sub={`${shortAddress(owner)} · you`} />
                <span role="cell">
                  <RoleBadge role="owner" />
                </span>
                <span role="cell" className="team-access">All DTFs · {liveDtfs.length} live</span>
                <span role="cell" className="muted">No limits</span>
                <span role="cell" className="team-actions">
                  <span className="team-owner-note">Signs changes</span>
                </span>
              </div>
            )}
            {shown.map((m) => (
              <div className="team-tr" role="row" key={m.wallet}>
                <MemberCell wallet={m.wallet} name={m.name} sub={m.name ? [shortAddress(m.wallet), m.email].filter(Boolean).join(" · ") : m.email || "No name set"} />
                <span role="cell">
                  <RoleBadge role={m.role} />
                </span>
                <span role="cell" className="team-access" title={m.role === "admin" ? "Every DTF you own, including future ones" : m.dtfIds.map(dtfName).join(", ")}>
                  {m.role === "admin" ? "All DTFs" : m.dtfIds.length === 1 ? dtfName(m.dtfIds[0]) : `${m.dtfIds.length} DTFs`}
                </span>
                <span role="cell">
                  <LimitCell member={m} />
                </span>
                <span role="cell" className="team-actions">
                  <button type="button" className="team-icon" aria-label={`Edit ${m.name || shortAddress(m.wallet)}`} title="Edit access" onClick={() => setEditing(m)}>
                    <PencilSimple size={15} />
                  </button>
                  <button type="button" className="team-icon danger" aria-label={`Remove ${m.name || shortAddress(m.wallet)}`} title="Remove from team" onClick={() => setRemoving(m)}>
                    <Trash size={15} />
                  </button>
                </span>
              </div>
            ))}
            {members.length === 0 && (
              <div className="team-empty">
                <strong>Just you so far</strong>
                <small>Add an admin to share the work, a manager to trade a DTF within limits, or a viewer for read-only reporting.</small>
                <button type="button" className="button small" onClick={() => setEditing("new")}>
                  <Plus size={14} /> Add your first member
                </button>
              </div>
            )}
            {members.length > 0 && shown.length === 0 && filter !== "admin" && (
              <div className="team-empty">
                <small>No {ROLE_INFO[filter as TeamRole].label.toLowerCase()}s yet.</small>
              </div>
            )}
          </div>
        </>
      )}

      {joined.length > 0 && (
        <section className="team-joined" aria-label="Teams you're on">
          <h4>Teams you&apos;re on</h4>
          <p>DTFs other owners shared with this wallet. You act on them within the limits they set.</p>
          <ul>
            {joined.map(({ owner: o, member }) => (
              <li key={o}>
                <RoleBadge role={member.role} />
                <span>
                  <strong>Owner {shortAddress(o)}</strong>
                  <small>{accessSentence(member, dtfName)}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="team-foot">
        <LockKey size={14} aria-hidden="true" />
        {isPreviewWallet(owner)
          ? "Preview: access changes are saved in this browser. The preview wallet never signs."
          : "You sign each change with your owner wallet. Nothing is sent on-chain and no gas is spent."}
      </p>

      {editing && (
        <MemberModal
          owner={owner}
          members={members}
          dtfs={liveDtfs}
          member={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(next, label) => {
            persist(next);
            app.notify({ kind: "success", title: label });
            setEditing(null);
          }}
        />
      )}
      {removing && (
        <Modal title={`Remove ${removing.name || shortAddress(removing.wallet)}?`} onClose={() => setRemoving(null)}>
          <p className="team-modal-text">
            They lose access to {removing.role === "admin" ? "all your DTFs" : `${removing.dtfIds.length} DTF${removing.dtfIds.length === 1 ? "" : "s"}`} straight away. Anything they already did stays in the DTF&apos;s activity. You can add them again later.
          </p>
          <RemoveActions
            owner={owner}
            member={removing}
            onCancel={() => setRemoving(null)}
            onDone={() => {
              persist(removeMember(members, removing.wallet));
              app.notify({ kind: "success", title: "Removed from team", body: removing.name || shortAddress(removing.wallet) });
              setRemoving(null);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function RemoveActions({ owner, member, onCancel, onDone }: { owner: string; member: TeamMember; onCancel: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button team-danger-solid"
          disabled={busy}
          onClick={async () => {
            if (!(await verifySensitive("Remove someone from your team"))) return;
            setBusy(true);
            setError("");
            try {
              await signChange(owner, `Dexponent team change\nRemove ${member.wallet}\nOwner ${owner}\n${new Date().toISOString()}`);
              onDone();
            } catch (e) {
              setError((e as { code?: number })?.code === 4001 ? "Signature declined. Nothing changed." : "Your wallet didn't sign. Nothing changed.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Trash size={15} /> {busy ? "Confirm in your wallet…" : "Remove member"}
        </button>
      </div>
    </>
  );
}

function Initials({ wallet, name }: { wallet: string; name: string }) {
  const h = parseInt(wallet.slice(2, 6), 16) % 360;
  const text = (name.trim() ? name.trim().split(/\s+/).map((p) => p[0]).join("") : wallet.slice(2, 4)).slice(0, 2).toUpperCase();
  return (
    <span className="team-avatar" aria-hidden="true" style={{ background: `hsl(${h} 45% 30%)`, color: `hsl(${h} 80% 82%)` }}>
      {text}
    </span>
  );
}

function MemberCell({ wallet, name, sub }: { wallet: string; name: string; sub: string }) {
  return (
    <span role="cell" className="team-member">
      <Initials wallet={wallet} name={name} />
      <span>
        <strong>{name || shortAddress(wallet)}</strong>
        <small className="mono">{sub}</small>
      </span>
    </span>
  );
}

function RoleBadge({ role }: { role: TeamRole | "owner" }) {
  const label = role === "owner" ? "Owner" : ROLE_INFO[role].label;
  const Icon = role === "owner" ? Crown : ROLE_ICON[role];
  return (
    <span className={`team-badge ${role}`}>
      <Icon size={12} aria-hidden="true" /> {label}
    </span>
  );
}

function LimitCell({ member }: { member: TeamMember }) {
  if (member.role === "admin") return <span className="muted">No limits</span>;
  if (member.role === "viewer") return <span className="muted">Read-only</span>;
  const l = member.limits ?? NO_LIMITS;
  if (l.tradeLimitUsd === null) return <span className="muted">No cap{l.maxBuyUsd || l.maxSellUsd ? " · per-trade max" : ""}</span>;
  const pct = Math.min(100, (member.usedUsd / l.tradeLimitUsd) * 100);
  return (
    <span className="team-limit">
      <span>
        {usd(member.usedUsd)} <small>of {usd(l.tradeLimitUsd)}{l.windowHours ? ` / ${windowLabel(l.windowHours)}` : " total"}</small>
      </span>
      <span className="team-limit-bar" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

type Draft = { wallet: string; name: string; email: string; role: TeamRole; dtfIds: string[]; cap: string; windowHours: number | null; maxBuy: string; maxSell: string; bridge: boolean };
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/,/g, "")));
const clean = (v: string) => v.replace(/[^0-9.,]/g, "");

function MemberModal({
  owner,
  members,
  dtfs,
  member,
  onClose,
  onSave,
}: {
  owner: string;
  members: TeamMember[];
  dtfs: Farm[];
  member: TeamMember | null;
  onClose: () => void;
  onSave: (next: TeamMember[], label: string) => void;
}) {
  const l = member?.limits ?? NO_LIMITS;
  const [d, setD] = useState<Draft>({
    wallet: member?.wallet ?? "",
    name: member?.name ?? "",
    email: member?.email ?? "",
    role: member?.role ?? "manager",
    dtfIds: member?.dtfIds ?? [],
    cap: l.tradeLimitUsd?.toString() ?? "",
    windowHours: member ? l.windowHours : 24,
    maxBuy: l.maxBuyUsd?.toString() ?? "",
    maxSell: l.maxSellUsd?.toString() ?? "",
    bridge: l.bridge,
  });
  const [query, setQuery] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signError, setSignError] = useState("");
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  const limits: ManagerLimits = { tradeLimitUsd: num(d.cap), windowHours: d.windowHours, maxBuyUsd: num(d.maxBuy), maxSellUsd: num(d.maxSell), bridge: d.bridge };
  const input: MemberInput = { wallet: d.wallet, name: d.name, email: d.email, role: d.role, dtfIds: d.dtfIds, limits: d.role === "manager" ? limits : null };
  const errors = memberErrors(input, { owner, members, editing: member?.wallet });
  const valid = Object.keys(errors).length === 0;
  const dtfName = (id: string) => dtfs.find((f) => f.id === id)?.name || "DTF";
  const shownDtfs = dtfs.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()));
  const anyPerp = d.dtfIds.some((id) => dtfs.find((f) => f.id === id)?.type === "PERPETUAL");
  const show = (k: keyof typeof errors) => (touched || (k === "wallet" ? d.wallet.length >= 42 : false)) && errors[k];

  async function submit() {
    setTouched(true);
    setSignError("");
    if (!valid) return;
    if (!(await verifySensitive(member ? "Change a team member's access" : "Add someone to your team"))) return;
    setBusy(true);
    try {
      await signChange(owner, `Dexponent team change\n${member ? "Update" : "Add"} ${d.wallet.trim()} as ${ROLE_INFO[d.role].label}\nOwner ${owner}\n${new Date().toISOString()}`);
      onSave(saveMember(members, input), member ? "Member updated" : `${ROLE_INFO[d.role].label} added`);
    } catch (e) {
      setSignError((e as { code?: number })?.code === 4001 ? "Signature declined in your wallet. Nothing changed." : "Your wallet didn't sign. Nothing changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={member ? "Edit member" : "Add a team member"} onClose={onClose} className="team-modal">
      <form
        className="team-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset>
          <legend>
            <span>1</span> Who
          </legend>
          <label className="field">
            <span>Wallet address</span>
            <input
              className="mono"
              value={d.wallet}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              readOnly={Boolean(member)}
              aria-invalid={Boolean(show("wallet"))}
              onChange={(e) => set({ wallet: e.target.value.trim() })}
            />
            {show("wallet") ? <small className="field-error">{errors.wallet}</small> : <small className="muted">They must have linked this wallet to their Dexponent account.</small>}
          </label>
          <div className="team-grid-2">
            <label className="field">
              <span>
                Name <em>optional</em>
              </span>
              <input value={d.name} maxLength={40} placeholder="e.g. Priya, trading desk" onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label className="field">
              <span>
                Email <em>optional</em>
              </span>
              <input type="email" value={d.email} maxLength={254} placeholder="name@company.com" aria-invalid={Boolean(show("email"))} onChange={(e) => set({ email: e.target.value })} />
              {show("email") && <small className="field-error">{errors.email}</small>}
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>
            <span>2</span> Role
          </legend>
          <div className="team-role-cards" role="radiogroup" aria-label="Role">
            {(["admin", "manager", "viewer"] as const).map((role) => {
              const Icon = ROLE_ICON[role];
              const info = ROLE_INFO[role];
              return (
                <button key={role} type="button" role="radio" aria-checked={d.role === role} className="team-role-card" onClick={() => set({ role })}>
                  <span className="team-role-card-top">
                    <span className={`team-role-icon ${role}`} aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <strong>{info.label}</strong>
                    {d.role === role && <Check size={15} className="team-role-check" aria-hidden="true" />}
                  </span>
                  <small>{info.summary}</small>
                  <ul>
                    {info.can.map((c) => (
                      <li key={c}>
                        <Check size={12} aria-hidden="true" /> {c}
                      </li>
                    ))}
                    {info.cannot.map((c) => (
                      <li key={c} className="no">
                        <X size={12} aria-hidden="true" /> {c}
                      </li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend>
            <span>3</span> DTF access
          </legend>
          {d.role === "admin" ? (
            <p className="team-note">Admins get every DTF you own, including ones you launch later.</p>
          ) : (
            <>
              <div className="team-dtf-tools">
                <label className="team-search">
                  <MagnifyingGlass size={14} aria-hidden="true" />
                  <input aria-label="Search DTFs" placeholder="Search DTFs…" value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
                <button type="button" className="text-link" onClick={() => set({ dtfIds: d.dtfIds.length === dtfs.length ? [] : dtfs.map((f) => f.id) })}>
                  {d.dtfIds.length === dtfs.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <ul className="team-dtfs">
                {shownDtfs.map((f) => {
                  const checked = d.dtfIds.includes(f.id);
                  return (
                    <li key={f.id}>
                      <label className={checked ? "checked" : ""}>
                        <input type="checkbox" checked={checked} onChange={() => set({ dtfIds: checked ? d.dtfIds.filter((x) => x !== f.id) : [...d.dtfIds, f.id] })} />
                        <AssetIcon symbol={String(f.values.tokenSymbol || f.name).slice(0, 3)} size={22} />
                        <span>
                          <strong>{f.name}</strong>
                          <small>{f.type === "PERPETUAL" ? "Perpetual" : f.type === "INDEX" ? "Index" : f.type === "DEGEN" ? "Degen" : f.type === "REBALANCED" ? "Rebalanced" : f.type === "SUPER" ? "Super" : "Spot"} · {f.network}</small>
                        </span>
                      </label>
                    </li>
                  );
                })}
                {shownDtfs.length === 0 && <li className="team-dtfs-empty">No DTFs match “{query}”.</li>}
              </ul>
              {show("dtfs") ? <small className="field-error">{errors.dtfs}</small> : <small className="muted">They only get access to the DTFs you check.</small>}
            </>
          )}
        </fieldset>

        {d.role === "manager" && (
          <fieldset>
            <legend>
              <span>4</span> Trading limits
            </legend>
            <div className="team-grid-2">
              <label className="field">
                <span>Trading limit (USD)</span>
                <input inputMode="decimal" placeholder="No cap" value={d.cap} onChange={(e) => set({ cap: clean(e.target.value) })} />
                <small className="muted">Total they can trade per window. Empty = no cap.</small>
              </label>
              <div className="field">
                <span>Resets every</span>
                <div className="team-chips" role="radiogroup" aria-label="Limit window">
                  {WINDOW_PRESETS.map((w) => (
                    <button key={w.label} type="button" role="radio" aria-checked={d.windowHours === w.hours} onClick={() => set({ windowHours: w.hours })}>
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="field">
                <span>Max buy per trade (USD)</span>
                <input inputMode="decimal" placeholder="No max" value={d.maxBuy} onChange={(e) => set({ maxBuy: clean(e.target.value) })} />
              </label>
              <label className="field">
                <span>Max sell per trade (USD)</span>
                <input inputMode="decimal" placeholder="No max" value={d.maxSell} onChange={(e) => set({ maxSell: clean(e.target.value) })} />
              </label>
            </div>
            <label className={`team-toggle ${anyPerp ? "" : "disabled"}`}>
              <input type="checkbox" checked={d.bridge && anyPerp} disabled={!anyPerp} onChange={(e) => set({ bridge: e.target.checked })} />
              <span>
                <strong>Allow bridging collateral</strong>
                <small>{anyPerp ? "Move margin between the DTF's network and its perp venue (send and withdraw)." : "Only applies to Perpetual DTFs. Pick one above to allow it."}</small>
              </span>
            </label>
            {errors.limits && <small className="field-error">{errors.limits}</small>}
          </fieldset>
        )}

        <div className="team-review" aria-live="polite">
          <strong>{d.name.trim() || (d.wallet.length >= 10 ? shortAddress(d.wallet) : "This member")}</strong>{" "}
          {accessSentence({ role: d.role, dtfIds: d.dtfIds, limits: d.role === "manager" ? limits : null }, dtfName).replace(/^Can/, "can")}
        </div>
        {signError && <p className="field-error" role="alert">{signError}</p>}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={busy || (touched && !valid)}>
            {busy ? "Confirm in your wallet…" : isPreviewWallet(owner) ? (member ? "Save member" : "Add member") : member ? "Sign and save" : "Sign and add"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
