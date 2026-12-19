"use client";
import {
  ArrowSquareOut,
  Buildings,
  Camera,
  Clock,
  EnvelopeSimple,
  Globe,
  IdentificationBadge,
  LinkedinLogo,
  MapPin,
  PencilSimple,
  SealCheck,
  ShieldCheck,
  TelegramLogo,
  Trash,
  UserCircle,
  Wallet,
  XCircle,
  XLogo,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCESS_CHANGE_EVENT, accessKey, parseAccessStatus, type AccessRecord, type AccessStatus } from "@/domain/access";
import {
  INDUSTRIES,
  PROFILE_LIMITS,
  TITLE_SUGGESTIONS,
  cleanProfile,
  identityLine,
  initials,
  isPlaceholderName,
  profileFieldErrors,
  type IdentityLine,
  type UserProfile,
} from "@/domain/profile";
import { useApp } from "./provider";
import { SignInGate } from "./sign-in-gate";
import { Modal } from "./ui";

/** The signed-in user's DTF access status and request, kept in sync with the DTF Access page. */
function useAccessRecord(identifier: string | undefined) {
  const [state, setState] = useState<{ status: AccessStatus; record: AccessRecord | null }>({ status: "none", record: null });
  useEffect(() => {
    if (!identifier) return setState({ status: "none", record: null });
    const read = () => {
      try {
        const raw = localStorage.getItem(accessKey(identifier));
        setState({ status: parseAccessStatus(raw), record: raw ? (JSON.parse(raw) as AccessRecord) : null });
      } catch {
        setState({ status: "none", record: null });
      }
    };
    read();
    window.addEventListener(ACCESS_CHANGE_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(ACCESS_CHANGE_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, [identifier]);
  return state;
}

/** Name, avatar and the status line shown under it (Guest → DTF Access status → role once verified). */
export function useIdentity() {
  const app = useApp();
  const { status, record } = useAccessRecord(app.session?.identifier);
  const session = app.session;
  // Name order: profile display name → name given on DTF Access → sign-in name (not "Google account"-style placeholders).
  const accessName = [record?.profile?.firstName, record?.profile?.lastName].filter((x) => x?.trim()).join(" ").trim() || record?.request?.name?.trim() || "";
  const signInName = session && !isPlaceholderName(session.name) ? session.name : "";
  const name = app.userProfile.displayName || accessName || signInName || (session ? "Your account" : app.profile.name);
  return { name, avatar: app.userProfile.avatar, line: identityLine(status, app.userProfile.title, record), status };
}

const STATE_TEXT: Record<IdentityLine["state"], string> = { guest: "", review: "DTF access under review", rejected: "DTF access rejected", verified: "DTF access verified" };

/**
 * The line under the user's name. `compact` (sidebar) keeps it to one word: "Guest", or
 * "Manager" with a status icon (clock = under review, cross = rejected, seal = verified).
 */
export function IdentityText({ line, compact = false }: { line: IdentityLine; compact?: boolean }) {
  const Icon = line.state === "review" ? Clock : line.state === "rejected" ? XCircle : line.state === "verified" ? SealCheck : null;
  const label = compact ? (line.state === "guest" ? "Guest" : "Manager") : line.label;
  return (
    <span className={`identity-line ${line.state}${compact ? " compact" : ""}`} title={STATE_TEXT[line.state] || undefined}>
      {Icon && <Icon size={13} weight="fill" aria-hidden="true" />}
      <span className="identity-text">{label}</span>
      {compact && STATE_TEXT[line.state] && <span className="sr-only">, {STATE_TEXT[line.state]}</span>}
    </span>
  );
}

export function Avatar({ name, src, size = 36, className = "" }: { name: string; src?: string; size?: number; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- user-uploaded data URL
    <img className={`avatar profile-avatar-img ${className}`} src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className={`avatar ${className}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

type EditFocus = "name" | "company" | "links";

/** Settings → General: profile card, company and links, with an edit dialog. */
export function ProfileSettings() {
  const app = useApp();
  const identity = useIdentity();
  const [editing, setEditing] = useState<EditFocus | null>(null);
  if (!app.session)
    return (
      <>
        <SignInGate title="Sign in to set up your profile" body="Subscribers see your name, role, bio and company on every DTF you manage." />
      </>
    );
  const p = app.userProfile;
  // Only nudge when we don't know the user's name from anywhere (profile, DTF Access or sign-in).
  const needsName = identity.name === "Your account";
  const links = [
    { key: "telegram", label: "Telegram", value: p.links.telegram, href: p.links.telegram ? `https://t.me/${p.links.telegram.replace(/^@/, "")}` : "", icon: TelegramLogo },
    { key: "x", label: "X", value: p.links.x, href: p.links.x ? `https://x.com/${p.links.x.replace(/^@/, "")}` : "", icon: XLogo },
    { key: "website", label: "Website", value: p.links.website.replace(/^https?:\/\//, ""), href: p.links.website, icon: Globe },
    { key: "linkedin", label: "LinkedIn", value: p.links.linkedin.replace(/^https?:\/\/(www\.)?/, ""), href: p.links.linkedin, icon: LinkedinLogo },
  ].filter((l) => l.value);

  return (
    <div className="pset">
      {needsName && (
        <div className="pset-nudge" role="status">
          <UserCircle size={18} aria-hidden="true" />
          <span>
            <strong>Add your display name</strong>
            <small>It&apos;s shown instead of “{app.session.name}” across Dexponent and to subscribers on your DTFs.</small>
          </span>
          <button type="button" className="button small primary" onClick={() => setEditing("name")}>
            Set up profile
          </button>
        </div>
      )}
      <div className="pset-grid">
        <section className="pset-card pset-identity" aria-label="Profile">
          <div className="pset-banner" aria-hidden="true" />
          <div className="pset-identity-top">
            <Avatar name={identity.name} src={p.avatar} size={88} className="pset-avatar" />
            <button type="button" className="button" onClick={() => setEditing("name")}>
              <PencilSimple size={15} /> Edit profile
            </button>
          </div>
          <h3>{identity.name || "Your name"}</h3>
          <IdentityText line={identity.line} />
          {p.bio && <p className="pset-bio">{p.bio}</p>}
          <dl className="pset-facts">
            <div>
              <dt>
                <EnvelopeSimple size={16} aria-hidden="true" /> Email
              </dt>
              <dd>{p.email || <span className="muted">Not added</span>}</dd>
            </div>
            <div>
              <dt>
                <IdentificationBadge size={16} aria-hidden="true" /> Role
              </dt>
              <dd>{identity.line.state === "verified" ? identity.line.label : p.title || <span className="muted">Not set</span>}</dd>
            </div>
            <div>
              <dt>
                <ShieldCheck size={16} aria-hidden="true" /> DTF access
              </dt>
              <dd>
                <AccessStatusText status={identity.status} />
              </dd>
            </div>
          </dl>
          <Link className="button pset-wallets" href="/app/settings/wallet">
            <Wallet size={16} /> Manage wallets
          </Link>
        </section>

        <div className="pset-side">
          <section className="pset-card" aria-label="Company">
            <div className="pset-company-head">
              <span className="pset-company-icon" aria-hidden="true">
                <Buildings size={22} />
              </span>
              <div>
                <span className="eyebrow">Company</span>
                <h3>{p.company.name || <span className="muted">No company added</span>}</h3>
              </div>
            </div>
            {p.company.about ? (
              <p className="pset-bio">{p.company.about}</p>
            ) : (
              <p className="pset-empty-copy">
                {p.company.name ? "Add a line about what your firm does." : "Add your firm or desk so subscribers know who runs the DTFs they invest in."}{" "}
                <button type="button" className="text-link" onClick={() => setEditing("company")}>
                  {p.company.name ? "Add details" : "Add company"}
                </button>
              </p>
            )}
            {(p.company.industry || p.company.location) && (
              <dl className="pset-pairs">
                {p.company.industry && (
                  <div>
                    <dt>Industry</dt>
                    <dd>{p.company.industry}</dd>
                  </div>
                )}
                {p.company.location && (
                  <div>
                    <dt>Location</dt>
                    <dd>
                      <MapPin size={14} aria-hidden="true" /> {p.company.location}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          <section className="pset-card" aria-label="Social links">
            <h3>Social links</h3>
            {links.length ? (
              <ul className="pset-links">
                {links.map((l) => (
                  <li key={l.key}>
                    <l.icon size={18} aria-hidden="true" />
                    <span>
                      <small>{l.label}</small>
                      <strong>{l.value}</strong>
                    </span>
                    <a href={l.href} target="_blank" rel="noreferrer" aria-label={`Open ${l.label}`} className="pset-icon">
                      <ArrowSquareOut size={16} />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pset-empty-copy">
                No links yet.{" "}
                <button type="button" className="text-link" onClick={() => setEditing("links")}>
                  Add Telegram, X or a website
                </button>
              </p>
            )}
          </section>
        </div>
      </div>
      {editing && <EditProfileModal focus={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AccessStatusText({ status }: { status: AccessStatus }) {
  if (status === "granted")
    return (
      <span className="identity-line verified">
        <SealCheck size={13} weight="fill" aria-hidden="true" /> Verified
      </span>
    );
  if (status === "requested")
    return (
      <span className="identity-line review">
        <Clock size={13} weight="fill" aria-hidden="true" /> Under review
      </span>
    );
  if (status === "rejected")
    return (
      <Link href="/app/access" className="identity-line rejected">
        <XCircle size={13} weight="fill" aria-hidden="true" /> Rejected · see why
      </Link>
    );
  return (
    <Link href="/app/access" className="text-link">
      Not requested · Request access
    </Link>
  );
}

/** Shrinks an uploaded photo to a 256px square data URL so it stays small in storage. */
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

function EditProfileModal({ focus, onClose }: { focus: EditFocus; onClose: () => void }) {
  const app = useApp();
  const identity = useIdentity();
  const [d, setD] = useState<UserProfile>(() => ({ ...app.userProfile, displayName: app.userProfile.displayName || (identity.name === "Your account" ? "" : identity.name) }));
  // Focus the field the user came for, once the dialog is open (autoFocus runs before showModal).
  useEffect(() => {
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>(`.pset-form [data-focus="${focus}"]`);
      el?.focus();
      el?.scrollIntoView({ block: "center" });
    }, 30);
    return () => clearTimeout(t);
  }, [focus]);
  // The DTF Access name loads just after mount; use it if the field is still empty.
  const knownName = identity.name === "Your account" ? "" : identity.name;
  useEffect(() => {
    if (knownName) setD((x) => (x.displayName ? x : { ...x, displayName: knownName }));
  }, [knownName]);
  const [touched, setTouched] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const errors = profileFieldErrors(d);
  const err = (k: keyof typeof errors) => (touched ? errors[k] : undefined);
  const setCompany = (patch: Partial<UserProfile["company"]>) => setD((x) => ({ ...x, company: { ...x.company, ...patch } }));
  const setLinks = (patch: Partial<UserProfile["links"]>) => setD((x) => ({ ...x, links: { ...x.links, ...patch } }));

  async function pickPhoto(file: File | undefined) {
    setPhotoError("");
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return setPhotoError("Use a PNG, JPG, WebP or GIF image.");
    if (file.size > 5_000_000) return setPhotoError("Use an image under 5 MB.");
    try {
      setD((x) => ({ ...x, avatar: "" }));
      const avatar = await resizeImage(file);
      setD((x) => ({ ...x, avatar }));
    } catch {
      setPhotoError("We couldn't read that image. Try another one.");
    }
  }

  function save() {
    setTouched(true);
    if (Object.keys(errors).length) return;
    if (app.saveUserProfile(cleanProfile(d))) {
      app.notify({ kind: "success", title: "Profile updated", body: "Subscribers see these details on your DTFs." });
      onClose();
    }
  }

  return (
    <Modal title="Edit profile" onClose={onClose} className="pset-modal">
      <form
        className="pset-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="pset-form-note">Subscribers see your name, role, bio and company on every DTF you manage.</p>
        <fieldset>
          <legend>Profile</legend>
          <div className="pset-photo">
            <Avatar name={d.displayName || "?"} src={d.avatar} size={64} className="pset-avatar-sm" />
            <label className="button small">
              <Camera size={14} /> {d.avatar ? "Change photo" : "Upload photo"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
            </label>
            {d.avatar && (
              <button type="button" className="button small pset-remove-photo" onClick={() => setD((x) => ({ ...x, avatar: "" }))}>
                <Trash size={14} /> Remove
              </button>
            )}
            {photoError ? <small className="field-error">{photoError}</small> : <small className="muted">Square images work best. Resized to 256 px.</small>}
          </div>
          <div className="pset-grid-2">
            <label className="field">
              <span>Display name</span>
              <input value={d.displayName} maxLength={PROFILE_LIMITS.displayName} placeholder="e.g. Saad Rahman" aria-invalid={Boolean(err("displayName"))} onChange={(e) => setD({ ...d, displayName: e.target.value })} data-focus="name" />
              {err("displayName") ? <small className="field-error">{err("displayName")}</small> : <small className="muted">Shown across Dexponent instead of your sign-in name.</small>}
            </label>
            <label className="field">
              <span>Role or title</span>
              <input list="pset-titles" value={d.title} maxLength={PROFILE_LIMITS.title} placeholder="e.g. Portfolio manager" onChange={(e) => setD({ ...d, title: e.target.value })} />
              <datalist id="pset-titles">
                {TITLE_SUGGESTIONS.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <small className="muted">Shown under your name once your DTF access is verified.</small>
            </label>
            <label className="field">
              <span>Contact email</span>
              <input type="email" value={d.email} maxLength={254} placeholder="you@company.com" aria-invalid={Boolean(err("email"))} onChange={(e) => setD({ ...d, email: e.target.value })} />
              {err("email") && <small className="field-error">{err("email")}</small>}
            </label>
          </div>
          <label className="field">
            <span>
              Bio <em>{d.bio.length}/{PROFILE_LIMITS.bio}</em>
            </span>
            <textarea rows={3} value={d.bio} maxLength={PROFILE_LIMITS.bio} placeholder="Your background and how you trade." onChange={(e) => setD({ ...d, bio: e.target.value })} />
          </label>
        </fieldset>

        <fieldset>
          <legend>Company</legend>
          <div className="pset-grid-2">
            <label className="field">
              <span>Company or desk</span>
              <input value={d.company.name} maxLength={PROFILE_LIMITS.field} placeholder="e.g. Dexponent" onChange={(e) => setCompany({ name: e.target.value })} data-focus="company" />
            </label>
            <label className="field">
              <span>Industry</span>
              <select value={d.company.industry} onChange={(e) => setCompany({ industry: e.target.value })}>
                <option value="">Select</option>
                {INDUSTRIES.map((i) => (
                  <option key={i}>{i}</option>
                ))}
                {d.company.industry && !INDUSTRIES.includes(d.company.industry) && <option>{d.company.industry}</option>}
              </select>
            </label>
            <label className="field">
              <span>Location</span>
              <input value={d.company.location} maxLength={PROFILE_LIMITS.field} placeholder="e.g. Dubai, UAE" onChange={(e) => setCompany({ location: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>
              About the company <em>{d.company.about.length}/{PROFILE_LIMITS.about}</em>
            </span>
            <textarea rows={3} value={d.company.about} maxLength={PROFILE_LIMITS.about} placeholder="What your firm does, in a sentence or two." onChange={(e) => setCompany({ about: e.target.value })} />
          </label>
        </fieldset>

        <fieldset>
          <legend>Social links</legend>
          <div className="pset-grid-2">
            <label className="field">
              <span>Telegram</span>
              <input value={d.links.telegram} placeholder="@handle" data-focus="links" aria-invalid={Boolean(err("telegram"))} onChange={(e) => setLinks({ telegram: e.target.value })} />
              {err("telegram") && <small className="field-error">{err("telegram")}</small>}
            </label>
            <label className="field">
              <span>X</span>
              <input value={d.links.x} placeholder="@handle" aria-invalid={Boolean(err("x"))} onChange={(e) => setLinks({ x: e.target.value })} />
              {err("x") && <small className="field-error">{err("x")}</small>}
            </label>
            <label className="field">
              <span>Website</span>
              <input value={d.links.website} placeholder="dexponent.com" aria-invalid={Boolean(err("website"))} onChange={(e) => setLinks({ website: e.target.value })} />
              {err("website") && <small className="field-error">{err("website")}</small>}
            </label>
            <label className="field">
              <span>LinkedIn</span>
              <input value={d.links.linkedin} placeholder="linkedin.com/in/you" aria-invalid={Boolean(err("linkedin"))} onChange={(e) => setLinks({ linkedin: e.target.value })} />
              {err("linkedin") && <small className="field-error">{err("linkedin")}</small>}
            </label>
          </div>
        </fieldset>
        {touched && Object.keys(errors).length > 0 && (
          <p className="field-error" role="alert">
            Fix the highlighted fields to save.
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save profile
          </button>
        </div>
      </form>
    </Modal>
  );
}
