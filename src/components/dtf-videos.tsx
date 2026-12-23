"use client";
/**
 * Manager videos: added in Edit profile (link or upload), shown to everyone on the DTF page's Videos tab
 * as a grid. Tapping a thumbnail plays the video in a large player on the page.
 */
import { ArrowSquareOut, LinkSimple, Play, Plus, Trash, UploadSimple, VideoCamera, X } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import type { Farm } from "@/domain/strategy";
import {
  MAX_VIDEO_MB,
  MAX_VIDEOS,
  VIDEO_ACCEPT,
  VIDEO_DESC_MAX,
  VIDEO_TITLE_MAX,
  embedUrl,
  parseVideoUrl,
  sourceLabel,
  thumbnailUrl,
  videoErrors,
  videoFileKey,
  type DtfVideo,
} from "@/domain/videos";
import { loadDocFile, saveDocFile } from "./doc-store";
import { useApp } from "./provider";

const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/* ───────────────────────── Subscriber view ───────────────────────── */

export function DtfVideosPanel({ videos, farmId, dtfName }: { videos: DtfVideo[]; farmId?: string; dtfName: string }) {
  const app = useApp();
  const [playing, setPlaying] = useState<DtfVideo | null>(null);

  // ?video=<id> opens that video straight away (shared links).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("video");
    const v = id ? videos.find((x) => x.id === id) : undefined;
    if (v) setPlaying(v);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function open(v: DtfVideo | null) {
    setPlaying(v);
    const url = new URL(window.location.href);
    if (v) url.searchParams.set("video", v.id);
    else url.searchParams.delete("video");
    window.history.replaceState(null, "", url);
  }

  async function copyLink(v: DtfVideo) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "videos");
    url.searchParams.set("video", v.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      app.toast("Video link copied.");
    } catch {
      app.toast("Couldn't copy the link. Copy it from the address bar instead.");
    }
  }

  return (
    <section className="dtfd-section" aria-labelledby="dtf-videos">
      <div className="dtfd-section-head">
        <h2 id="dtf-videos">Videos {videos.length > 0 && <span className="muted">({videos.length})</span>}</h2>
      </div>
      {videos.length ? (
        <ul className="vid-grid" aria-label={`Videos from the manager of ${dtfName}`}>
          {videos.map((v) => {
            const thumb = thumbnailUrl(v);
            return (
              <li key={v.id} className="vid-card">
                <button type="button" className="vid-thumb" onClick={() => open(v)} aria-label={`Play ${v.title}`}>
                  {thumb ? <img src={thumb} alt="" loading="lazy" /> : <VideoCamera size={34} aria-hidden="true" />}
                  <span className="vid-play" aria-hidden="true">
                    <Play size={20} weight="fill" />
                  </span>
                </button>
                <div className="vid-body">
                  <h3>{v.title}</h3>
                  {v.description && <p>{v.description}</p>}
                  <div className="vid-link">
                    {v.url ? (
                      <a href={parseVideoUrl(v.url)?.url ?? v.url} target="_blank" rel="noopener noreferrer nofollow">
                        Watch on {sourceLabel(v)} <ArrowSquareOut size={13} aria-hidden="true" />
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <button type="button" onClick={() => copyLink(v)}>
                        <LinkSimple size={13} aria-hidden="true" /> Copy video link
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="dtfd-empty-line">The manager hasn&apos;t published any videos yet.</p>
      )}
      {playing && <VideoPlayer video={playing} farmId={farmId} onClose={() => open(null)} />}
    </section>
  );
}

/** Large player over the page. Links play in the provider's embed; uploads and direct files in <video>. */
function VideoPlayer({ video, farmId, onClose }: { video: DtfVideo; farmId?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const src = video.url ? parseVideoUrl(video.url) : null;
  const embed = src ? embedUrl(src) : null;
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    if (!video.file || !farmId) return;
    let url: string | null = null;
    let live = true;
    loadDocFile(videoFileKey(farmId, video.id))
      .then((blob) => {
        if (!live) return;
        if (!blob) return setMissing(true);
        url = URL.createObjectURL(blob);
        setFileUrl(url);
      })
      .catch(() => live && setMissing(true));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [video, farmId]);

  return (
    <dialog
      ref={ref}
      className="vid-player"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vid-player-head">
        <div>
          <h2 id={titleId}>{video.title}</h2>
          <span>{sourceLabel(video)}</span>
        </div>
        <button type="button" className="icon-button" aria-label="Close video" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="vid-stage">
        {embed ? (
          <iframe
            src={embed}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : src?.kind === "direct" ? (
          <video src={src.url} controls autoPlay playsInline />
        ) : fileUrl ? (
          <video src={fileUrl} poster={video.poster} controls autoPlay playsInline />
        ) : (
          <p className="vid-stage-note">
            {missing ? "This video file isn't available in this browser. Uploads are kept on the device they were added from (preview)." : "Loading video…"}
          </p>
        )}
      </div>
      {video.description && <p className="vid-player-desc">{video.description}</p>}
    </dialog>
  );
}

/* ───────────────────────── Manager field (Edit profile) ───────────────────────── */

/** Grabs a frame from an uploaded video as a small JPEG poster. Resolves to undefined if it can't. */
function capturePoster(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (out?: string) => {
      URL.revokeObjectURL(url);
      resolve(out);
    };
    const timer = window.setTimeout(() => done(), 8000);
    v.muted = true;
    v.preload = "metadata";
    v.playsInline = true;
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(1, (v.duration || 2) / 4);
    };
    v.onseeked = () => {
      try {
        const w = Math.min(640, v.videoWidth || 640);
        const h = Math.round(w * ((v.videoHeight || 360) / (v.videoWidth || 640)));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d")!.drawImage(v, 0, 0, w, h);
        window.clearTimeout(timer);
        done(c.toDataURL("image/jpeg", 0.72));
      } catch {
        window.clearTimeout(timer);
        done();
      }
    };
    v.onerror = () => {
      window.clearTimeout(timer);
      done();
    };
    v.src = url;
  });
}

export function VideosField({ farm, change }: { farm: Farm; change: (patch: Partial<Farm>) => void }) {
  const videos = farm.videos ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <div className="ws-field">
      <div className="ws-label">
        <span>Videos</span>
        <span className="ws-label-aside">Optional · {videos.length} of {MAX_VIDEOS}</span>
      </div>
      {videos.length > 0 && (
        <ul className="vid-edit-list">
          {videos.map((v) => {
            const thumb = thumbnailUrl(v);
            return (
              <li key={v.id}>
                <span className="vid-edit-thumb">{thumb ? <img src={thumb} alt="" /> : <VideoCamera size={18} aria-hidden="true" />}</span>
                <span className="vid-edit-name">
                  <strong>{v.title}</strong>
                  <small>{v.file ? `${v.file.name} · ${sizeLabel(v.file.size)}` : sourceLabel(v)}</small>
                </span>
                <button type="button" className="icon-button ws-icon-btn" aria-label={`Remove ${v.title}`} onClick={() => change({ videos: videos.filter((x) => x.id !== v.id) })}>
                  <Trash size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <VideoForm
          farmId={farm.id}
          onCancel={() => setAdding(false)}
          onAdd={(v) => {
            change({ videos: [...videos, v] });
            setAdding(false);
          }}
        />
      ) : (
        <button type="button" className="ws-doc-add vid-add" disabled={videos.length >= MAX_VIDEOS} onClick={() => setAdding(true)}>
          <Plus size={14} />
          <strong>Add video</strong>
          <span>· YouTube or Vimeo link, or upload MP4/WebM up to {MAX_VIDEO_MB} MB</span>
        </button>
      )}
    </div>
  );
}

function VideoForm({ farmId, onAdd, onCancel }: { farmId: string; onAdd: (v: DtfVideo) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<"link" | "upload">("link");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"title" | "description" | "url" | "file", string>>>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = { title: useId(), desc: useId(), url: useId() };

  function pick(f: File | undefined) {
    if (!f) return;
    if (!/^video\/(mp4|webm|quicktime)$/.test(f.type)) return setErrors({ file: "Choose an MP4, WebM or MOV video." });
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return setErrors({ file: `Videos can be up to ${MAX_VIDEO_MB} MB. Upload it to YouTube or Vimeo and paste the link instead.` });
    setErrors({});
    setFile(f);
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, VIDEO_TITLE_MAX));
  }

  async function submit() {
    const problems = videoErrors({ title, description, url: mode === "link" ? url : "", hasFile: mode === "upload" && !!file });
    if (mode === "upload" && !file) return setErrors({ ...problems, url: undefined, file: "Choose a video file." });
    if (Object.keys(problems).length) return setErrors(problems);
    const id = crypto.randomUUID();
    const base = { id, title: title.trim(), description: description.trim(), at: new Date().toISOString() };
    if (mode === "link") return onAdd({ ...base, url: parseVideoUrl(url)!.url });
    setBusy(true);
    try {
      await saveDocFile(videoFileKey(farmId, id), file!);
      const poster = await capturePoster(file!);
      onAdd({ ...base, file: { name: file!.name, size: file!.size, type: file!.type }, ...(poster ? { poster } : {}) });
    } catch {
      setErrors({ file: "Couldn't save the video in this browser. Storage may be full; try a smaller file or a link." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="vid-form">
      <div className="segmented vid-mode" role="radiogroup" aria-label="Video source">
        {(["link", "upload"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? "active" : ""} onClick={() => { setMode(m); setErrors({}); }}>
            {m === "link" ? <><LinkSimple size={14} aria-hidden="true" /> Paste a link</> : <><UploadSimple size={14} aria-hidden="true" /> Upload a file</>}
          </button>
        ))}
      </div>
      {mode === "link" ? (
        <label className="vid-input" htmlFor={ids.url}>
          <span>Video link</span>
          <input id={ids.url} placeholder="https://youtube.com/watch?v=…" value={url} aria-invalid={!!errors.url} onChange={(e) => setUrl(e.target.value)} />
          {errors.url && <small className="field-error">{errors.url}</small>}
        </label>
      ) : (
        <div className="vid-input">
          <span>Video file</span>
          <input ref={fileRef} type="file" accept={VIDEO_ACCEPT} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="button" onClick={() => fileRef.current?.click()}>
            <UploadSimple size={15} /> {file ? `${file.name} · ${sizeLabel(file.size)}` : `Choose a video (up to ${MAX_VIDEO_MB} MB)`}
          </button>
          {errors.file && <small className="field-error">{errors.file}</small>}
          <small className="muted">Preview: uploads are kept in this browser only.</small>
        </div>
      )}
      <label className="vid-input" htmlFor={ids.title}>
        <span>Title</span>
        <input id={ids.title} maxLength={VIDEO_TITLE_MAX + 20} placeholder="Strategy walkthrough" value={title} aria-invalid={!!errors.title} onChange={(e) => setTitle(e.target.value)} />
        {errors.title && <small className="field-error">{errors.title}</small>}
      </label>
      <label className="vid-input" htmlFor={ids.desc}>
        <span>
          Description <small className="muted">Optional · {description.trim().length}/{VIDEO_DESC_MAX}</small>
        </span>
        <textarea id={ids.desc} rows={2} placeholder="What subscribers will learn from this video" value={description} aria-invalid={!!errors.description} onChange={(e) => setDescription(e.target.value)} />
        {errors.description && <small className="field-error">{errors.description}</small>}
      </label>
      <div className="vid-form-actions">
        <button type="button" className="button small" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="button small primary" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Add video"}</button>
      </div>
    </div>
  );
}
