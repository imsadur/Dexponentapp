"use client";
import {
  ArrowRight,
  CaretDown,
  Check,
  CheckCircle,
  Circle,
  Clock,
  EnvelopeSimple,
  LockSimple,
  PencilSimple,
  SealCheck,
  SignIn,
  Ticket,
  UserPlus,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ACCESS_CHANGE_EVENT,
  DEMO_INVITE_CODES,
  PLAN_MAX,
  PREVIEW_ACCESS_STATES,
  REVIEW_BUSINESS_DAYS,
  accessKey,
  addBusinessDays,
  isPreviewAccessState,
  previewRecord,
  type AccessStatus,
  type PreviewAccessState,
  contactMethods,
  emptyRecord,
  formatInviteCode,
  isInviteFormat,
  profileComplete,
  profileErrors,
  redeemInvite,
  requestErrors,
  tradingBackgrounds,
  type AccessRecord,
  type AccessRequest,
  type ContactMethod,
  type ManagerProfile,
  type RequestField,
  type TradingBackground,
  safeReturnPath,
} from "@/domain/access";
import { useApp } from "./provider";
import { formatDate } from "@/domain/format";
import { PageHeading } from "./ui";

const RETURN = "/app/access/";

/** Draft (or other in-app page) to return to once access is granted, from `?next=`. */
function useReturnTo() {
  const [returnTo, setReturnTo] = useState<string | null>(null);
  useEffect(() => {
    setReturnTo(safeReturnPath(new URLSearchParams(window.location.search).get("next")));
  }, []);
  return returnTo;
}

export function DtfAccess() {
  const app = useApp();
  return (
    <div className="access-page">
      <PageHeading
        title="DTF Access"
        description="Manager access to launch DTFs"
      />
      {!app.ready ? (
        <div className="access-card access-loading" aria-busy="true">Checking your account…</div>
      ) : app.session ? (
        <SignedInAccess key={app.session.identifier} />
      ) : (
        <SignedOutAccess />
      )}
    </div>
  );
}

function SignedOutAccess() {
  // Keep any draft return path through sign-in so the manager lands back on their DTF.
  const returnTo = useReturnTo();
  const next = `?next=${encodeURIComponent(returnTo ? `${RETURN}?next=${encodeURIComponent(returnTo)}` : RETURN)}`;
  return (
    <>
      <section className="access-card access-gate">
        <span className="access-gate-icon"><LockSimple size={22} /></span>
        <div>
          <h2>Sign in to request manager access</h2>
          <p>We need to know who&apos;s launching a DTF. Sign in with Google, X or email, and you&apos;ll come straight back here.</p>
        </div>
        <div className="access-gate-actions">
          <Link className="button primary" href={`/login/${next}`}><SignIn size={16} /> Sign in</Link>
        </div>
      </section>
      <ol className="access-preview" aria-label="How access works">
        <li><span>1</span><div><strong>Sign in</strong><small>Google, X or email</small></div></li>
        <li><span>2</span><div><strong>Manager profile</strong><small>Your name and verified email</small></div></li>
        <li><span>3</span><div><strong>Deployment access</strong><small>Redeem an invitation or request access</small></div></li>
      </ol>
      <p className="access-lp-note">
        Subscribers only need a connected wallet. <Link href="/app/strategies">Explore DTFs</Link>
      </p>
    </>
  );
}

function useAccessRecord() {
  const app = useApp();
  const session = app.session!;
  const key = accessKey(session.identifier);
  const [record, setRecord] = useState<AccessRecord>(() => emptyRecord(session.identifier, session.method, session.name));

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setRecord(JSON.parse(raw) as AccessRecord);
    } catch {
      /* fall back to a fresh record */
    }
  }, [key]);

  function save(next: AccessRecord) {
    setRecord(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(ACCESS_CHANGE_EVENT));
    } catch {
      app.toast("Saved for this visit only. Browser storage is unavailable.");
    }
  }
  return [record, save] as const;
}

function SignedInAccess() {
  const app = useApp();
  const [record, save] = useAccessRecord();
  const returnTo = useReturnTo();
  const complete = profileComplete(record.profile);
  const [editingProfile, setEditingProfile] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const showProfileForm = !complete || editingProfile;

  function applyPreview(state: PreviewAccessState) {
    setResubmitting(false);
    save(previewRecord(record, state));
  }
  // Preview only: /app/access/?state=review (or new, approved, rejected) opens that state directly.
  const appliedFromUrl = useRef(false);
  useEffect(() => {
    if (appliedFromUrl.current) return;
    const params = new URLSearchParams(window.location.search);
    const state = params.get("state");
    if (!isPreviewAccessState(state)) return;
    appliedFromUrl.current = true;
    applyPreview(state);
    params.delete("state");
    const rest = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.profile]);

  const profileCard = (
    <section className="access-card" aria-labelledby="access-profile-title">
      <header className="access-card-head">
        <div>
          <h2 id="access-profile-title">Manager profile</h2>
          <p>Shown to subscribers on your DTFs. Required to launch, including with an invitation.</p>
        </div>
        {!showProfileForm && (
          <button className="button" onClick={() => setEditingProfile(true)}><PencilSimple size={15} /> Edit</button>
        )}
      </header>
      {showProfileForm ? (
        <ProfileForm
          initial={record.profile}
          canCancel={complete}
          onCancel={() => setEditingProfile(false)}
          onSave={(profile) => {
            save({ ...record, profile });
            setEditingProfile(false);
            app.toast("Manager profile saved");
          }}
        />
      ) : (
        <div className="access-identity">
          <span className="avatar">{initials(record.profile)}</span>
          <div>
            <strong>{[record.profile.firstName, record.profile.lastName].filter(Boolean).join(" ")}</strong>
            <span>
              {record.profile.contactEmail}
              <EmailBadge verified={record.profile.emailVerified} />
            </span>
          </div>
        </div>
      )}
    </section>
  );

  const submitRequest = (request: AccessRequest) => {
    save({ profile: record.profile, status: "requested", request });
    setResubmitting(false);
    app.toast(resubmitting ? "Request resubmitted" : "Access request submitted");
  };
  const redeem = () => {
    save({ ...record, status: "granted", grantedVia: "invitation", decision: { at: new Date().toISOString() } });
    setResubmitting(false);
    app.toast("Invitation redeemed. You can now launch DTFs.");
  };
  const launchHref = returnTo ?? "/app/farms/new";
  const launchLabel = returnTo ? "Back to your DTF" : "Create your first DTF";

  let accessBody: ReactNode;
  if (!complete) {
    accessBody = (
      <div className="access-result muted">
        <LockSimple size={20} />
        <div>
          <strong>Complete your manager profile first</strong>
          <p>Add your name and contact email above to continue.</p>
        </div>
      </div>
    );
  } else if (record.status === "granted") {
    accessBody = (
      <ApprovedState
        record={record}
        primary={<Link className="button primary" href={launchHref}>{launchLabel} <ArrowRight size={15} /></Link>}
      />
    );
  } else if (record.status === "requested" && record.request) {
    accessBody = (
      <ReviewState
        request={record.request}
        continueHref={launchHref}
        continueLabel={returnTo ? "Back to your DTF" : "Keep building"}
        onEdit={() => save({ ...record, status: "none" })}
        onWithdraw={() => {
          save({ profile: record.profile, status: "none" });
          app.toast("Access request withdrawn");
        }}
      />
    );
  } else if (record.status === "rejected" && !resubmitting) {
    accessBody = <RejectedState record={record} onResubmit={() => setResubmitting(true)} />;
  } else {
    accessBody = (
      <>
        {resubmitting && record.decision?.reason ? (
          <div className="access-callout danger" role="note">
            <WarningCircle size={18} weight="fill" />
            <div>
              <strong>Address the reviewer&apos;s note</strong>
              <p>{record.decision.reason}</p>
            </div>
          </div>
        ) : null}
        <AccessOptions record={record} onGranted={redeem} onRequested={submitRequest} resubmit={resubmitting} />
        {resubmitting && (
          <button className="text-link access-cancel" type="button" onClick={() => setResubmitting(false)}>
            Cancel and keep the previous decision
          </button>
        )}
      </>
    );
  }

  const accessHead: Record<AccessStatus, { title: string; body: string }> = {
    none: {
      title: "Get access to launch DTFs",
      body: "Dexponent verifies every manager before their first DTF goes live. It protects subscribers, and it's what lets them trust your DTF.",
    },
    requested: { title: "Deployment access", body: "We're reviewing your request. Your drafts stay saved while you wait." },
    granted: { title: "Deployment access", body: "You're verified. Every DTF still gets a final review screen before it deploys." },
    rejected: {
      title: "Deployment access",
      body: resubmitting ? "Update your request below. A new review starts when you resubmit." : "This decision isn't final. You can update your request and resubmit.",
    },
  };
  const head = accessHead[record.status];

  const accessCard = (
    <section className="access-card" aria-labelledby="access-deploy-title">
      <header className="access-card-head">
        <div>
          <h2 id="access-deploy-title">{head.title}</h2>
          <p>{head.body}</p>
        </div>
      </header>
      {accessBody}
    </section>
  );

  return (
    <>
      <PreviewStateBar current={record.status} onPick={applyPreview} />
      <ol className="access-steps" aria-label="Access progress">
        <Step tone="done" title="Account" status="Complete" />
        <Step tone={complete ? "done" : "todo"} title="Manager profile" status={complete ? "Complete" : "Name and email needed"} />
        <AccessStep record={record} />
      </ol>
      {complete ? (
        <>
          {accessCard}
          {profileCard}
        </>
      ) : (
        <>
          {profileCard}
          {accessCard}
        </>
      )}
    </>
  );
}

type Tone = "done" | "pending" | "rejected" | "todo";

function Step({ tone, title, status, detail }: { tone: Tone; title: string; status: string; detail?: string }) {
  const icon =
    tone === "done" ? (
      <CheckCircle size={30} weight="fill" />
    ) : tone === "pending" ? (
      <Clock size={30} weight="fill" />
    ) : tone === "rejected" ? (
      <XCircle size={30} weight="fill" />
    ) : (
      <Circle size={30} />
    );
  return (
    <li className={`access-step ${tone}`}>
      {icon}
      <div>
        <strong>{title}</strong>
        <small>
          <span className="access-step-status">{status}</span>
          {detail && <span className="access-step-detail"> · {detail}</span>}
        </small>
      </div>
    </li>
  );
}

function AccessStep({ record }: { record: AccessRecord }) {
  switch (record.status) {
    case "granted":
      return <Step tone="done" title="Deployment access" status="Approved" detail={record.grantedVia === "invitation" ? "Invitation" : undefined} />;
    case "requested":
      return <Step tone="pending" title="Deployment access" status="In review" detail={record.request ? `since ${shortDate(record.request.submittedAt)}` : undefined} />;
    case "rejected":
      return <Step tone="rejected" title="Deployment access" status="Not approved" />;
    default:
      return <Step tone="todo" title="Deployment access" status="Not started" />;
  }
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Preview only: jump between access states to check every screen. */
function PreviewStateBar({ current, onPick }: { current: AccessStatus; onPick: (state: PreviewAccessState) => void }) {
  const active: Record<AccessStatus, PreviewAccessState> = { none: "new", requested: "review", granted: "approved", rejected: "rejected" };
  return (
    <nav className="access-preview-bar" aria-label="Preview access states">
      <span className="access-preview-tag">Preview</span>
      <span className="access-preview-label">Simulate review outcome:</span>
      {PREVIEW_ACCESS_STATES.map((s) => (
        <a
          key={s.id}
          href={`?state=${s.id}`}
          aria-current={active[current] === s.id ? "true" : undefined}
          onClick={(e) => {
            e.preventDefault();
            onPick(s.id);
          }}
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}

function ReviewState({
  request,
  continueHref,
  continueLabel,
  onEdit,
  onWithdraw,
}: {
  request: AccessRequest;
  continueHref: string;
  continueLabel: string;
  onEdit: () => void;
  onWithdraw: () => void;
}) {
  const due = addBusinessDays(request.submittedAt, REVIEW_BUSINESS_DAYS).toISOString();
  const method = contactMethods.find((m) => m.id === request.contactMethod)?.label;
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  return (
    <div className="access-review">
      <div className="access-status-panel pending">
        <span className="access-status-icon"><Clock size={26} weight="fill" /></span>
        <div>
          <strong>Your request is under review</strong>
          <p>Submitted {formatDate(request.submittedAt)} · Decision expected by {formatDate(due)}</p>
        </div>
      </div>
      <ol className="access-progress" aria-label="Review progress">
        <li className="done"><span><Check size={14} weight="bold" /></span><div><strong>Submitted</strong><small>{shortDate(request.submittedAt)}</small></div></li>
        <li className="current" aria-current="step"><span><Clock size={14} weight="fill" /></span><div><strong>In review</strong><small>2–3 business days</small></div></li>
        <li><span>3</span><div><strong>Decision</strong><small>{request.contactMethod === "email" ? "By email" : `On ${method}`}</small></div></li>
        <li><span>4</span><div><strong>Launch</strong><small>Deploy unlocks</small></div></li>
      </ol>
      <div className="access-wait">
        <div>
          <strong>While you wait, keep building</strong>
          <p>Drafts are saved. Everything up to the final deploy works without approval.</p>
        </div>
        <Link className="button primary" href={continueHref}>{continueLabel} <ArrowRight size={15} /></Link>
      </div>
      <details className="access-details">
        <summary>Your request <CaretDown size={14} /></summary>
        <RequestDetails request={request} />
        <div className="access-actions">
          <button className="button" onClick={onEdit}><PencilSimple size={15} /> Edit request</button>
          {confirmWithdraw ? (
            <span className="access-confirm">
              Withdraw this request?
              <button className="button ghost-danger" onClick={onWithdraw}>Withdraw</button>
              <button className="button" onClick={() => setConfirmWithdraw(false)}>Keep it</button>
            </span>
          ) : (
            <button className="button ghost-danger" onClick={() => setConfirmWithdraw(true)}>Withdraw</button>
          )}
        </div>
      </details>
    </div>
  );
}

function ApprovedState({ record, primary }: { record: AccessRecord; primary: ReactNode }) {
  const via = record.grantedVia === "invitation" ? "with an invitation code" : "after review";
  return (
    <div className="access-review">
      <div className="access-status-panel success">
        <span className="access-status-icon"><SealCheck size={26} weight="fill" /></span>
        <div>
          <strong>You&apos;re approved to launch DTFs</strong>
          <p>{record.decision ? `Approved ${formatDate(record.decision.at)} ${via}` : `Access granted ${via}`}</p>
        </div>
      </div>
      <ul className="access-unlocks" aria-label="What's unlocked">
        <li><CheckCircle size={18} weight="fill" /> Deploy Index, Spot and Perpetual DTFs</li>
        <li><CheckCircle size={18} weight="fill" /> List DTFs publicly in Explore</li>
        <li><CheckCircle size={18} weight="fill" /> Accept subscriber deposits</li>
      </ul>
      <div className="access-actions">
        {primary}
        <Link className="button" href="/app/farms">My DTFs</Link>
      </div>
    </div>
  );
}

function RejectedState({ record, onResubmit }: { record: AccessRecord; onResubmit: () => void }) {
  return (
    <div className="access-review">
      <div className="access-status-panel danger">
        <span className="access-status-icon"><XCircle size={26} weight="fill" /></span>
        <div>
          <strong>Your request wasn&apos;t approved</strong>
          <p>{record.decision ? `Reviewed ${formatDate(record.decision.at)}` : "Reviewed by Dexponent"}</p>
        </div>
      </div>
      {record.decision?.reason && (
        <div className="access-note">
          <span>Reviewer note</span>
          <p>{record.decision.reason}</p>
        </div>
      )}
      <div className="access-next">
        <strong>What you can do</strong>
        <ul>
          <li><PencilSimple size={16} /> Update your request with the missing details and resubmit. It goes back into review.</li>
          <li><Ticket size={16} /> Have an invitation code from Dexponent or a partner? Redeem it instead.</li>
          <li><EnvelopeSimple size={16} /> Questions about the decision? Reply to the email we sent you.</li>
        </ul>
      </div>
      <div className="access-actions">
        <button className="button primary" onClick={onResubmit}>Update and resubmit <ArrowRight size={15} /></button>
      </div>
      {record.request && (
        <details className="access-details">
          <summary>Your previous request <CaretDown size={14} /></summary>
          <RequestDetails request={record.request} />
        </details>
      )}
    </div>
  );
}

function RequestDetails({ request }: { request: AccessRequest }) {
  const background = tradingBackgrounds.find((b) => b.id === request.background)?.label;
  return (
    <dl className="access-summary">
      <div><dt>Submitted</dt><dd>{formatDate(request.submittedAt)}</dd></div>
      <div><dt>Background</dt><dd>{background}</dd></div>
      <div><dt>Contact</dt><dd>{request.contact}</dd></div>
      <div><dt>Plan</dt><dd>{request.plan}</dd></div>
    </dl>
  );
}

function EmailBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="access-badge ok"><SealCheck size={12} weight="fill" /> Verified</span>
  ) : (
    <span className="access-badge warn">Unverified</span>
  );
}

const initials = (p: ManagerProfile) =>
  `${p.firstName.charAt(0)}${p.lastName.charAt(0) || p.firstName.charAt(1) || ""}`.toUpperCase();

function Field({
  label,
  hint,
  error,
  optional,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className={`access-field ${error ? "invalid" : ""}`}>
      <label htmlFor={htmlFor}>
        {label} {optional && <span>Optional</span>}
      </label>
      {children}
      {error ? (
        <p className="access-error" id={`${htmlFor}-error`}><WarningCircle size={13} /> {error}</p>
      ) : (
        hint && <p className="access-hint">{hint}</p>
      )}
    </div>
  );
}

function ProfileForm({
  initial,
  canCancel,
  onCancel,
  onSave,
}: {
  initial: ManagerProfile;
  canCancel: boolean;
  onCancel: () => void;
  onSave: (profile: ManagerProfile) => void;
}) {
  const id = useId();
  const [profile, setProfile] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? profileErrors(profile) : {};
  const emailLocked = initial.emailVerified;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const found = profileErrors(profile);
    if (Object.keys(found).length) {
      document.getElementById(`${id}-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    onSave({ ...profile, firstName: profile.firstName.trim(), lastName: profile.lastName.trim(), contactEmail: profile.contactEmail.trim() });
  }

  return (
    <form className="access-form" onSubmit={submit} noValidate>
      <div className="access-grid">
        <Field label="Display name" htmlFor={`${id}-firstName`} error={errors.firstName}>
          <input
            id={`${id}-firstName`}
            value={profile.firstName}
            autoComplete="given-name"
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={errors.firstName ? `${id}-firstName-error` : undefined}
            onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
          />
        </Field>
        <Field label="Last name" optional htmlFor={`${id}-lastName`}>
          <input
            id={`${id}-lastName`}
            value={profile.lastName}
            autoComplete="family-name"
            onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
          />
        </Field>
      </div>
      <Field
        label="Contact email"
        htmlFor={`${id}-contactEmail`}
        error={errors.contactEmail}
        hint={emailLocked ? "Verified when you signed in. Used for access decisions and subscriber inquiries." : "We'll verify this address before approving access."}
      >
        <div className="access-input-badge">
          <input
            id={`${id}-contactEmail`}
            type="email"
            value={profile.contactEmail}
            readOnly={emailLocked}
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.contactEmail)}
            aria-describedby={errors.contactEmail ? `${id}-contactEmail-error` : undefined}
            onChange={(e) => setProfile({ ...profile, contactEmail: e.target.value })}
          />
          <EmailBadge verified={emailLocked} />
        </div>
      </Field>
      <div className="access-actions">
        <button className="button primary" type="submit">Save profile</button>
        {canCancel && <button className="button" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function AccessOptions({
  record,
  onGranted,
  onRequested,
  resubmit = false,
}: {
  record: AccessRecord;
  onGranted: () => void;
  onRequested: (request: AccessRequest) => void;
  resubmit?: boolean;
}) {
  const [mode, setMode] = useState<"request" | "invite">("request");
  return (
    <>
      <div className="access-switch" role="tablist" aria-label="How do you want to get access?">
        <button role="tab" aria-selected={mode === "request"} onClick={() => setMode("request")}>
          <UserPlus size={16} /> Request access
        </button>
        <button role="tab" aria-selected={mode === "invite"} onClick={() => setMode("invite")}>
          <Ticket size={16} /> I have an invitation
        </button>
      </div>
      <div role="tabpanel">
        {mode === "invite" ? <InviteForm onGranted={onGranted} /> : <RequestForm record={record} onSubmit={onRequested} resubmit={resubmit} />}
      </div>
    </>
  );
}

function InviteForm({ onGranted }: { onGranted: () => void }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    timer.current = setTimeout(() => {
      const result = redeemInvite(code);
      setBusy(false);
      if (result.ok) onGranted();
      else setError(result.error);
    }, 500);
  }

  return (
    <form className="access-form access-invite" onSubmit={submit} noValidate>
      <Field
        label="Invitation code"
        htmlFor={`${id}-code`}
        error={error}
        hint={<>Each code works once. Preview: use code <code>{DEMO_INVITE_CODES[0]}</code></>}
      >
        <div className="access-invite-row">
          <input
            id={`${id}-code`}
            className="access-code-input"
            value={code}
            placeholder="DTF-XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-code-error` : undefined}
            onChange={(e) => {
              setCode(formatInviteCode(e.target.value));
              setError("");
            }}
          />
          <button className="button primary" type="submit" disabled={!isInviteFormat(code) || busy}>
            {busy ? "Checking…" : "Redeem"}
          </button>
        </div>
      </Field>
    </form>
  );
}

function RequestForm({ record, onSubmit, resubmit }: { record: AccessRecord; onSubmit: (request: AccessRequest) => void; resubmit?: boolean }) {
  const id = useId();
  const previous = record.request;
  const [name, setName] = useState(previous?.name ?? [record.profile.firstName, record.profile.lastName].filter(Boolean).join(" "));
  const [country, setCountry] = useState(previous?.country ?? "");
  const [background, setBackground] = useState<TradingBackground>(previous?.background ?? "independent");
  const [contactMethod, setContactMethod] = useState<ContactMethod>(previous?.contactMethod ?? "email");
  const [contact, setContact] = useState(previous?.contact ?? record.profile.contactEmail);
  const [plan, setPlan] = useState(previous?.plan ?? "");
  const [submitted, setSubmitted] = useState(false);

  const draft = { name, country, background, contactMethod, contact, plan };
  const errors = submitted ? requestErrors(draft) : {};
  const method = contactMethods.find((m) => m.id === contactMethod)!;
  const fieldId = (field: RequestField) => `${id}-${field}`;
  const describedBy = (field: RequestField) => (errors[field] ? `${fieldId(field)}-error` : undefined);

  function chooseContact(next: ContactMethod) {
    setContactMethod(next);
    setContact(next === "email" ? record.profile.contactEmail : "");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const found = requestErrors(draft);
    const first = Object.keys(found)[0] as RequestField | undefined;
    if (first) {
      document.getElementById(fieldId(first))?.focus();
      return;
    }
    onSubmit({
      ...draft,
      name: name.trim(),
      country: country.trim(),
      contact: contact.trim(),
      plan: plan.trim(),
      submittedAt: new Date().toISOString(),
    });
  }

  return (
    <form className="access-form" onSubmit={submit} noValidate>
      <div className="access-grid">
        <Field label="Name" htmlFor={fieldId("name")} error={errors.name}>
          <input id={fieldId("name")} value={name} autoComplete="name" aria-invalid={Boolean(errors.name)} aria-describedby={describedBy("name")} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Country or region" htmlFor={fieldId("country")} error={errors.country}>
          <input id={fieldId("country")} value={country} autoComplete="country-name" placeholder="e.g. United Kingdom" aria-invalid={Boolean(errors.country)} aria-describedby={describedBy("country")} onChange={(e) => setCountry(e.target.value)} />
        </Field>
      </div>

      <fieldset className="access-fieldset">
        <legend>Trading background</legend>
        <div className="access-options">
          {tradingBackgrounds.map((item) => (
            <label key={item.id} className={`access-option ${background === item.id ? "selected" : ""}`}>
              <input type="radio" name={`${id}-background`} value={item.id} checked={background === item.id} onChange={() => setBackground(item.id)} />
              <strong>{item.label}</strong>
              <small>{item.hint}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <Field
        label="Tell us about the strategy"
        htmlFor={fieldId("plan")}
        error={errors.plan}
        hint={<span className="access-counter">{plan.trim().length}/{PLAN_MAX}</span>}
      >
        <textarea
          id={fieldId("plan")}
          rows={4}
          value={plan}
          maxLength={PLAN_MAX + 50}
          placeholder="e.g. A BTC/ETH/SOL index with capped allocations, targeting subscribers who want diversified large-cap exposure."
          aria-invalid={Boolean(errors.plan)}
          aria-describedby={describedBy("plan")}
          onChange={(e) => setPlan(e.target.value)}
        />
      </Field>

      <fieldset className="access-fieldset">
        <legend>How should we reach you?</legend>
        <div className="access-segment" role="radiogroup" aria-label="Preferred contact">
          {contactMethods.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={contactMethod === m.id} onClick={() => chooseContact(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <Field label={method.field} htmlFor={fieldId("contact")} error={errors.contact}>
          <input
            id={fieldId("contact")}
            type={contactMethod === "email" ? "email" : "text"}
            value={contact}
            placeholder={method.placeholder}
            autoComplete={contactMethod === "email" ? "email" : "off"}
            aria-invalid={Boolean(errors.contact)}
            aria-describedby={describedBy("contact")}
            onChange={(e) => setContact(e.target.value)}
          />
        </Field>
      </fieldset>

      <div className="access-actions split">
        <p>We only use these details to review your request. Background is self-reported.</p>
        <button className="button primary" type="submit">{resubmit ? "Resubmit request" : "Submit request"} <ArrowRight size={15} /></button>
      </div>
    </form>
  );
}
