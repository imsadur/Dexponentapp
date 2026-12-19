"use client";
import { CheckCircle, Circle, FileText, ImageSquare, Paperclip, Trash, UserCircle, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import {
  POST_KINDS,
  POST_KIND_LABEL,
  maxPostLimit,
  postError,
  postLimit,
  postsFor,
  profileSteps,
  type DtfPost,
  type PostAttachment,
  type PostKind,
} from "@/domain/community";
import type { PublicDtf } from "@/domain/dtf";
import { timeAgo } from "@/domain/dtf-workspace";
import { strategyHref } from "@/domain/routes";
import { generatedAvatar } from "@/domain/wallet-account";
import { deleteDocFile, openDocFile, saveDocFile } from "./doc-store";
import { useIdentity } from "./profile-settings";
import { useApp } from "./provider";
import { imageDataUrl } from "./rich-text";
import { usePosts } from "./use-posts";

const PAGE = 8;
const MAX_IMAGE_MB = 5;
const MAX_DOC_MB = 10;
const DOC_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt";
const DOC_TYPES = new Set(["PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX", "CSV", "TXT"]);
const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const newId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * The Activity tab on a DTF page: subscribers post comments, feedback, suggestions or their own thesis,
 * with one image or document. Posts start at 180 characters; completing the profile raises the limit.
 */
export function DtfCommunity({ dtf, canPost, blocked }: { dtf: PublicDtf; canPost: boolean; blocked?: { title: string; body: string; href?: string; label?: string } }) {
  const app = useApp();
  const { posts, add, remove } = usePosts();
  const [now] = useState(() => Date.now());
  const [shown, setShown] = useState(PAGE);
  const list = useMemo(() => postsFor(dtf, posts, now), [dtf, posts, now]);
  const me = app.wallet?.toLowerCase() ?? "";
  return (
    <div className="cm">
      {canPost ? <Composer dtf={dtf} onPost={add} /> : blocked && <ComposerBlocked {...blocked} />}
      {list.length ? (
        <ul className="cm-list" aria-label={`Posts on ${dtf.name}`}>
          {list.slice(0, shown).map((p) => (
            <PostCard key={p.id} post={p} now={now} mine={!!me && p.author === me} onDelete={() => deletePost(p, me, remove, app.toast)} />
          ))}
        </ul>
      ) : (
        <p className="dtfd-empty-line">No posts yet. Subscribers can share feedback, suggestions or their thesis here.</p>
      )}
      <div className="cm-foot">
        <span>Example posts are simulated · your posts are saved in this browser (preview)</span>
        {shown < list.length && (
          <button type="button" className="button small" onClick={() => setShown((n) => n + PAGE)}>
            Show more
          </button>
        )}
      </div>
    </div>
  );
}

function deletePost(p: DtfPost, me: string, remove: (id: string, author: string) => void, toast: (m: string) => void) {
  try {
    remove(p.id, me);
    if (p.attachment?.kind === "doc") deleteDocFile(p.attachment.key).catch(() => undefined);
    toast("Post deleted.");
  } catch {
    toast("Couldn't delete the post. Try again.");
  }
}

function ComposerBlocked({ title, body, href, label }: { title: string; body: string; href?: string; label?: string }) {
  return (
    <div className="cm-blocked">
      <strong>{title}</strong>
      <span>{body}</span>
      {href && label && <Link className="button small" href={href}>{label}</Link>}
    </div>
  );
}

function Composer({ dtf, onPost }: { dtf: PublicDtf; onPost: (p: DtfPost) => void }) {
  const app = useApp();
  const identity = useIdentity();
  const steps = profileSteps(app.userProfile);
  const limit = postLimit(steps);
  const [kind, setKind] = useState<PostKind>("comment");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ attachment: PostAttachment; blob?: Blob } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const imageRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const counterId = useId();
  const nudgeId = useId();
  const over = text.trim().length > limit;
  const problem = postError(text, limit, !!file);

  async function pickImage(f: File | undefined) {
    if (!f) return;
    setError("");
    if (!f.type.startsWith("image/")) return setError("Choose a PNG, JPG, GIF or WebP image.");
    if (f.size > MAX_IMAGE_MB * 1024 * 1024) return setError(`Images can be up to ${MAX_IMAGE_MB} MB.`);
    try {
      setFile({ attachment: { kind: "image", name: f.name, dataUrl: await imageDataUrl(f, 1000) } });
    } catch {
      setError("Couldn't read that image. Try another file.");
    }
  }
  function pickDoc(f: File | undefined) {
    if (!f) return;
    setError("");
    const type = (f.name.split(".").pop() || "").toUpperCase();
    if (!DOC_TYPES.has(type)) return setError("Attach a PDF, Word, Excel, PowerPoint, CSV or text file.");
    if (f.size > MAX_DOC_MB * 1024 * 1024) return setError(`Documents can be up to ${MAX_DOC_MB} MB.`);
    setFile({ attachment: { kind: "doc", name: f.name, type, size: f.size, key: "" }, blob: f });
  }

  async function submit() {
    if (problem || busy || !app.wallet) return setError(problem ?? "");
    setBusy(true);
    setError("");
    const id = newId();
    let attachment = file?.attachment;
    try {
      if (attachment?.kind === "doc" && file?.blob) {
        attachment = { ...attachment, key: `post:${id}` };
        await saveDocFile(attachment.key, file.blob);
      }
      const author = app.wallet.toLowerCase();
      onPost({
        id,
        dtfId: dtf.id,
        author,
        name: identity.name,
        avatar: identity.avatar || generatedAvatar(author),
        kind,
        text: text.trim(),
        ...(attachment ? { attachment } : {}),
        at: new Date().toISOString(),
      });
      setText("");
      setFile(null);
      app.toast("Posted.");
    } catch {
      if (attachment?.kind === "doc") deleteDocFile(`post:${id}`).catch(() => undefined);
      setError("Couldn't save your post. Your browser storage may be full; remove the attachment or try a smaller file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cm-composer">
      <div className="cm-kinds" role="radiogroup" aria-label="Post type">
        {POST_KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "active" : ""} onClick={() => setKind(k)}>
            {POST_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className={`cm-input ${over ? "over" : ""}`}>
        <img className="cm-avatar" src={identity.avatar || generatedAvatar((app.wallet ?? "").toLowerCase())} alt="" width={32} height={32} />
        <textarea
          aria-label={`Write a ${POST_KIND_LABEL[kind].toLowerCase()} on ${dtf.name}`}
          aria-describedby={`${counterId}${over ? ` ${nudgeId}` : ""}`}
          aria-invalid={over}
          placeholder={kind === "thesis" ? "Why you hold this DTF…" : kind === "suggestion" ? "What would make this DTF better?" : kind === "feedback" ? "What's working, what isn't…" : "Share a thought with other subscribers…"}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {file && (
        <div className="cm-attachment">
          {file.attachment.kind === "image" ? <img src={file.attachment.dataUrl} alt="" /> : <FileText size={18} aria-hidden="true" />}
          <span>
            {file.attachment.name}
            {file.attachment.kind === "doc" && <small> · {file.attachment.type} · {sizeLabel(file.attachment.size)}</small>}
          </span>
          <button type="button" aria-label="Remove attachment" onClick={() => setFile(null)}>
            <X size={14} />
          </button>
        </div>
      )}
      {over && <ProfileNudge id={nudgeId} limit={limit} />}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="cm-actions">
        <div className="cm-attach">
          <input ref={imageRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={docRef} type="file" accept={DOC_ACCEPT} hidden onChange={(e) => { pickDoc(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="icon-button" aria-label="Attach an image" title="Attach an image" onClick={() => imageRef.current?.click()}>
            <ImageSquare size={18} />
          </button>
          <button type="button" className="icon-button" aria-label="Attach a document" title="Attach a document" onClick={() => docRef.current?.click()}>
            <Paperclip size={18} />
          </button>
        </div>
        <span id={counterId} className={`cm-count ${over ? "over" : ""}`}>
          {text.trim().length} / {limit}
        </span>
        <button type="button" className="button primary small" disabled={!!problem || busy} onClick={submit}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
    </div>
  );
}

/** Shown when a post runs past the limit: what to complete to write more. */
function ProfileNudge({ id, limit }: { id: string; limit: number }) {
  const app = useApp();
  const steps = profileSteps(app.userProfile);
  const max = maxPostLimit(steps);
  return (
    <div className="cm-nudge" id={id} role="status">
      <UserCircle size={22} aria-hidden="true" />
      <div>
        <strong>Want to write more? Complete your profile.</strong>
        <p>
          You can write {limit} characters now. Each step adds more, up to {max.toLocaleString("en-US")}.
        </p>
        <ul>
          {steps.map((s) => (
            <li key={s.id} className={s.done ? "done" : ""}>
              {s.done ? <CheckCircle size={15} weight="fill" aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
              <span>{s.label}</span>
              <small>{s.done ? "Done" : `+${s.bonus} characters`}</small>
            </li>
          ))}
        </ul>
        <Link className="button small" href="/app/settings">
          Complete profile
        </Link>
      </div>
    </div>
  );
}

export function PostCard({ post, now, mine, onDelete, showDtf }: { post: DtfPost; now: number; mine: boolean; onDelete: () => void; showDtf?: { name: string } }) {
  const app = useApp();
  const a = post.attachment;
  return (
    <li className="cm-post">
      <img className="cm-avatar" src={post.avatar || generatedAvatar(post.author)} alt="" width={32} height={32} />
      <div className="cm-body">
        <div className="cm-meta">
          <strong>{mine ? "You" : post.name}</strong>
          <span className={`cm-kind ${post.kind}`}>{POST_KIND_LABEL[post.kind]}</span>
          {post.sample && <span className="cm-sample">Example</span>}
          {showDtf && (
            <Link className="cm-dtf" href={strategyHref(post.dtfId)}>
              on {showDtf.name}
            </Link>
          )}
          <time dateTime={post.at} title={new Date(post.at).toLocaleString()}>
            {timeAgo(post.at, now)}
          </time>
          {mine && (
            <button type="button" className="cm-delete" aria-label="Delete post" title="Delete post" onClick={onDelete}>
              <Trash size={14} />
            </button>
          )}
        </div>
        {post.text && <p className="cm-text">{post.text}</p>}
        {a?.kind === "image" && <img className="cm-image" src={a.dataUrl} alt={a.name} loading="lazy" />}
        {a?.kind === "doc" && (
          <button
            type="button"
            className="cm-doc"
            onClick={() => openDocFile(a.key, a.name, a.type).then((ok) => ok || app.toast("This file isn't available in this browser."))}
          >
            <FileText size={18} aria-hidden="true" />
            <span>
              {a.name}
              <small>
                {a.type} · {sizeLabel(a.size)}
              </small>
            </span>
          </button>
        )}
      </div>
    </li>
  );
}

/** The signed-in subscriber's own posts across every DTF (Positions → My activity → Posts). */
export function MyPosts({ dtfs, kind = "all", dtfId }: { dtfs: { id: string; name: string }[]; kind?: PostKind | "all"; dtfId?: string }) {
  const app = useApp();
  const { posts, remove } = usePosts();
  const [now] = useState(() => Date.now());
  const me = app.wallet?.toLowerCase() ?? "";
  const names = useMemo(() => new Map(dtfs.map((d) => [d.id, d.name])), [dtfs]);
  const mine = useMemo(
    () =>
      posts
        .filter((p) => p.author === me && (kind === "all" || p.kind === kind) && (!dtfId || p.dtfId === dtfId))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [posts, me, kind, dtfId],
  );
  if (!mine.length)
    return (
      <p className="dtfd-empty-line">
        {kind !== "all" || dtfId
          ? "Nothing matches this filter yet."
          : "You haven't posted yet. Open a DTF you hold and share a comment, feedback, a suggestion or your thesis in its Activity tab."}
      </p>
    );
  return (
    <ul className="cm-list">
      {mine.map((p) => (
        <PostCard key={p.id} post={p} now={now} mine onDelete={() => deletePost(p, me, remove, app.toast)} showDtf={{ name: names.get(p.dtfId) ?? "DTF" }} />
      ))}
    </ul>
  );
}
