"use client";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ImageSquare,
  LinkSimple,
  ListBullets,
  ListNumbers,
  Minus,
  Paperclip,
  Quotes,
  Smiley,
  TextB,
  TextItalic,
  TextStrikethrough,
  TextUnderline,
  TextAa,
  Eraser,
  CaretDown,
  VideoCamera,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { escapeHtml, richTextPlain } from "@/domain/thesis";

/* ─────────────────────────── sanitising ─────────────────────────── */

/**
 * Rich text is stored as HTML and shown to LPs, so everything goes through an allowlist: known formatting tags
 * only, links to http(s)/mailto/attached documents, inline images as data URLs, and text colours as plain
 * rgb/hex values. Scripts, event handlers, iframes, styles beyond colour and every other attribute are dropped.
 */
const KEEP = new Set(["P", "BR", "H2", "H3", "STRONG", "B", "EM", "I", "U", "S", "STRIKE", "BLOCKQUOTE", "UL", "OL", "LI", "A", "SPAN", "IMG", "HR", "MARK", "FIGURE"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "NOSCRIPT", "SVG", "MATH", "LINK", "META", "BASE", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT", "VIDEO", "AUDIO", "CANVAS", "HEAD", "TITLE"]);
const RENAME: Record<string, string> = { DIV: "P", H1: "H2", H4: "H3", H5: "H3", H6: "H3", FONT: "SPAN", CODE: "SPAN", PRE: "P" };
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
const SAFE_IMG = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;
const DOC_LINK = /^#doc-[\w-]{1,64}$/;
const VIDEO_LINK = /^#video-[\w-]{1,64}$/;

function safeHref(href: string): string | null {
  const h = href.trim();
  if (DOC_LINK.test(h) || VIDEO_LINK.test(h)) return h;
  if (/^mailto:[^\s<>"]+$/i.test(h)) return h;
  try {
    const url = new URL(h);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function cleanStyle(el: Element): string {
  const style = (el as HTMLElement).style;
  const out: string[] = [];
  const color = style?.color || (el.tagName === "FONT" ? el.getAttribute("color") ?? "" : "");
  if (color && COLOR.test(color.trim())) out.push(`color: ${color.trim()}`);
  const bg = style?.backgroundColor;
  if (bg && COLOR.test(bg.trim()) && !/^rgba\(0, 0, 0, 0\)$/.test(bg)) out.push(`background-color: ${bg.trim()}`);
  return out.join("; ");
}

function cleanNode(node: Node, doc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) return [doc.createTextNode(node.textContent ?? "")];
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (DROP.has(tag)) return [];
  const kids = () => Array.from(el.childNodes).flatMap((c) => cleanNode(c, doc));
  const name = RENAME[tag] ?? tag;
  if (!KEEP.has(name)) return kids();
  const out = doc.createElement(name.toLowerCase());
  if (name === "A") {
    const href = safeHref(el.getAttribute("href") ?? "");
    if (!href) return kids();
    out.setAttribute("href", href);
    if (href.startsWith("#doc-")) out.setAttribute("data-doc", href.slice(5));
    else if (href.startsWith("#video-")) out.setAttribute("data-video", href.slice(7));
    else {
      out.setAttribute("target", "_blank");
      out.setAttribute("rel", "noopener noreferrer nofollow");
    }
  }
  if (name === "IMG") {
    const src = el.getAttribute("src") ?? "";
    if (!SAFE_IMG.test(src)) return [];
    out.setAttribute("src", src);
    out.setAttribute("alt", (el.getAttribute("alt") ?? "").slice(0, 200));
    out.setAttribute("loading", "lazy");
    return [out];
  }
  if (name === "SPAN" || name === "MARK" || name === "P" || name === "H2" || name === "H3" || name === "LI") {
    const style = cleanStyle(el);
    if (style) out.setAttribute("style", style);
    if (name === "SPAN" && !style) return kids();
  }
  for (const k of kids()) out.appendChild(k);
  return [out];
}

/** Returns safe HTML. Browser only (uses DOMParser); on the server it returns "". */
export function sanitizeRichText(html: string): string {
  if (typeof window === "undefined" || !html) return "";
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  const target = document.implementation.createHTMLDocument("");
  const wrap = target.createElement("div");
  for (const n of Array.from(parsed.body.childNodes).flatMap((c) => cleanNode(c, target))) wrap.appendChild(n);
  return wrap.innerHTML;
}

export { richTextPlain };

/* ─────────────────────────── editor ─────────────────────────── */

const TEXT_COLORS: { name: string; value: string }[] = [
  { name: "Default", value: "" },
  { name: "Green", value: "#3dc486" },
  { name: "Red", value: "#ff5f4f" },
  { name: "Amber", value: "#e0b85a" },
  { name: "Blue", value: "#5aa9ff" },
  { name: "Purple", value: "#b18cff" },
  { name: "Pink", value: "#f472b6" },
  { name: "Grey", value: "#9a9aa6" },
];
const HIGHLIGHTS: { name: string; value: string }[] = [
  { name: "None", value: "" },
  { name: "Green", value: "rgba(61, 196, 134, 0.22)" },
  { name: "Amber", value: "rgba(224, 184, 90, 0.26)" },
  { name: "Blue", value: "rgba(90, 169, 255, 0.24)" },
  { name: "Red", value: "rgba(255, 95, 79, 0.22)" },
];
const EMOJI: { label: string; items: string[] }[] = [
  { label: "Markets", items: ["📈", "📉", "📊", "💰", "🪙", "💵", "🏦", "💹", "🧾", "⚖️", "🎯", "🧮"] },
  { label: "Signals", items: ["🚀", "🔥", "⚡", "💡", "✅", "⚠️", "❗", "🛡️", "🔒", "⏱️", "📌", "🔔"] },
  { label: "People", items: ["👋", "👍", "👏", "🙌", "🤝", "💪", "🧠", "👀", "😀", "😎", "🤔", "🙏"] },
  { label: "Objects", items: ["🌐", "🧪", "🛠️", "📄", "📎", "🗓️", "🏁", "🌱", "🌊", "☀️", "🌙", "⭐"] },
];
const BLOCKS = [
  { tag: "p", label: "Paragraph" },
  { tag: "h2", label: "Heading" },
  { tag: "h3", label: "Subheading" },
  { tag: "blockquote", label: "Quote" },
] as const;
const MAX_IMAGES = 4;
const MAX_IMAGE_PX = 1200;

/** Downscales an image file to at most `maxPx` wide and returns a JPEG/PNG data URL. Also used for post images. */
export async function imageDataUrl(file: File, maxPx = MAX_IMAGE_PX): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("unreadable"));
      i.src = url;
    });
    const scale = Math.min(1, maxPx / img.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return file.type === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}


type Popover = "block" | "color" | "emoji" | "link" | null;

export type AttachResult = { id: string; name: string } | { error: string };
/** A video the manager added from the editor (null when they cancelled). */
export type VideoResult = { id: string; title: string } | null;

export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder,
  maxChars = 5000,
  onAttach,
  onAddVideo,
  error,
  labelledBy,
  label,
  hint,
  compact = false,
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  maxChars?: number;
  /** Saves an attached file with the DTF's documents and returns its id, so LPs can open it from the text. */
  onAttach?: (file: File) => Promise<AttachResult>;
  /** Adds a video (link or upload) to the DTF's Videos and returns it, so a link can go in the text. */
  onAddVideo?: () => Promise<VideoResult>;
  error?: string;
  labelledBy?: string;
  /** Accessible name when there's no visible label to point at. */
  label?: string;
  /** Replaces the default help line under the editor. */
  hint?: string;
  /** Shorter editor with the essential tools only (posts). */
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const range = useRef<Range | null>(null);
  const [pop, setPop] = useState<Popover>(null);
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [block, setBlock] = useState("p");
  const [linkUrl, setLinkUrl] = useState("");
  const [note, setNote] = useState("");
  const [count, setCount] = useState(() => richTextPlain(value).length);
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const hintId = useId();

  // Load the stored value once (and whenever it changes from outside while the editor isn't focused).
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    const clean = sanitizeRichText(value);
    if (el.innerHTML !== clean) el.innerHTML = clean;
    setCount(richTextPlain(clean).length);
  }, [value]);

  const emit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const html = el.innerHTML === "<br>" ? "" : el.innerHTML;
    setCount(richTextPlain(html).length);
    onChange(html);
  }, [onChange]);

  const refreshState = useCallback(() => {
    const el = ref.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return;
    range.current = sel.getRangeAt(0).cloneRange();
    const q = (c: string) => {
      try {
        return document.queryCommandState(c);
      } catch {
        return false;
      }
    };
    setActive({ bold: q("bold"), italic: q("italic"), underline: q("underline"), strikeThrough: q("strikeThrough"), ul: q("insertUnorderedList"), ol: q("insertOrderedList") });
    let b = "p";
    try {
      b = String(document.queryCommandValue("formatBlock") || "p").toLowerCase().replace(/[<>]/g, "");
    } catch {
      /* keep paragraph */
    }
    setBlock(["h2", "h3", "blockquote"].includes(b) ? b : "p");
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshState);
    return () => document.removeEventListener("selectionchange", refreshState);
  }, [refreshState]);

  // Close popovers on outside click or Escape.
  useEffect(() => {
    if (!pop) return;
    const down = (e: PointerEvent) => {
      if (!toolbarRef.current?.contains(e.target as Node)) setPop(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPop(null);
        ref.current?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [pop]);

  function restore() {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (range.current && sel) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
    try {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      /* older browsers */
    }
  }
  function exec(command: string, arg?: string) {
    restore();
    document.execCommand(command, false, arg);
    emit();
    refreshState();
  }
  function insertHtml(html: string) {
    restore();
    document.execCommand("insertHTML", false, html);
    emit();
  }
  function setBlockTag(tag: string) {
    // Toggling the same block back to a paragraph.
    exec("formatBlock", `<${tag === block && tag !== "p" ? "p" : tag}>`);
    setPop(null);
  }
  function applyLink() {
    const href = safeHref(/^[\w.-]+\.[a-z]{2,}/i.test(linkUrl) && !/^https?:/i.test(linkUrl) ? `https://${linkUrl}` : linkUrl);
    if (!href) return setNote("Enter a full web address, like https://example.com.");
    const sel = range.current;
    if (sel && !sel.collapsed) exec("createLink", href);
    else insertHtml(`<a href="${escapeHtml(href)}">${escapeHtml(linkUrl)}</a>&nbsp;`);
    setLinkUrl("");
    setPop(null);
    setNote("");
  }
  async function addImages(files: File[]) {
    const have = ref.current?.querySelectorAll("img").length ?? 0;
    const room = MAX_IMAGES - have;
    if (room <= 0) return setNote(`Up to ${MAX_IMAGES} images. Attach more as documents.`);
    for (const file of files.filter((f) => /^image\/(png|jpe?g|webp|gif)$/.test(f.type)).slice(0, room)) {
      if (file.size > 8 * 1024 * 1024) {
        setNote(`${file.name} is larger than 8 MB.`);
        continue;
      }
      try {
        const src = await imageDataUrl(file);
        insertHtml(`<p><img src="${src}" alt="${escapeHtml(file.name.replace(/\.[^.]+$/, ""))}"></p><p><br></p>`);
        setNote("");
      } catch {
        setNote(`Couldn't read ${file.name}. Try a PNG or JPG.`);
      }
    }
  }
  async function attach(files: File[]) {
    if (!onAttach) return;
    for (const file of files) {
      const res = await onAttach(file);
      if ("error" in res) return setNote(res.error);
      insertHtml(`<a href="#doc-${res.id}">📎 ${escapeHtml(res.name)}</a>&nbsp;`);
      setNote(`${res.name} was added to your documents too.`);
    }
  }
  async function addVideo() {
    if (!onAddVideo) return;
    refreshState();
    const v = await onAddVideo();
    if (!v) return;
    insertHtml(`<a href="#video-${v.id}">🎬 ${escapeHtml(v.title)}</a>&nbsp;`);
    setNote(`${v.title} was added to your Videos too.`);
  }
  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    e.preventDefault();
    if (images.length) return void addImages(images);
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    const safe = html ? sanitizeRichText(html) : escapeHtml(text).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");
    insertHtml(safe);
  }
  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    e.preventDefault();
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length) void addImages(images);
    const others = files.filter((f) => !f.type.startsWith("image/"));
    if (others.length) void attach(others);
  }
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      refreshState();
      setPop("link");
    }
  }

  const over = count > maxChars;
  const Btn = ({ label, on, onClick, children }: { label: string; on?: boolean; onClick: () => void; children: ReactNode }) => (
    <button type="button" className="rt-btn" aria-label={label} title={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );

  return (
    <div className={compact ? "rt rt-compact" : "rt"} data-invalid={!!error || over}>
      <div className="rt-toolbar" role="toolbar" aria-label="Formatting" ref={toolbarRef}>
        {!compact && <div className="rt-group">
          <button type="button" className="rt-btn rt-block" aria-haspopup="menu" aria-expanded={pop === "block"} onMouseDown={(e) => e.preventDefault()} onClick={() => setPop(pop === "block" ? null : "block")}>
            {BLOCKS.find((b) => b.tag === block)?.label ?? "Paragraph"} <CaretDown size={11} />
          </button>
          {pop === "block" && (
            <div className="rt-pop rt-menu" role="menu">
              {BLOCKS.map((b) => (
                <button key={b.tag} type="button" role="menuitem" className={`rt-menu-item rt-menu-${b.tag}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setBlockTag(b.tag)}>
                  {b.label}
                </button>
              ))}
            </div>
          )}
        </div>}
        {!compact && <span className="rt-sep" aria-hidden="true" />}
        <Btn label="Bold (⌘B)" on={active.bold} onClick={() => exec("bold")}><TextB size={16} weight="bold" /></Btn>
        <Btn label="Italic (⌘I)" on={active.italic} onClick={() => exec("italic")}><TextItalic size={16} /></Btn>
        <Btn label="Underline (⌘U)" on={active.underline} onClick={() => exec("underline")}><TextUnderline size={16} /></Btn>
        {!compact && <Btn label="Strikethrough" on={active.strikeThrough} onClick={() => exec("strikeThrough")}><TextStrikethrough size={16} /></Btn>}
        {!compact && <div className="rt-group">
          <Btn label="Text colour and highlight" on={pop === "color"} onClick={() => setPop(pop === "color" ? null : "color")}><TextAa size={16} /></Btn>
          {pop === "color" && (
            <div className="rt-pop rt-colors">
              <span className="rt-pop-label">Text colour</span>
              <div className="rt-swatches">
                {TEXT_COLORS.map((c) => (
                  <button key={c.name} type="button" className="rt-swatch" aria-label={`Text colour ${c.name}`} title={c.name} style={{ ["--sw" as string]: c.value || "var(--text-primary)" }} onMouseDown={(e) => e.preventDefault()} onClick={() => { exec("foreColor", c.value || "inherit"); if (!c.value) exec("removeFormat"); setPop(null); }} />
                ))}
              </div>
              <span className="rt-pop-label">Highlight</span>
              <div className="rt-swatches">
                {HIGHLIGHTS.map((c) => (
                  <button key={c.name} type="button" className="rt-swatch rt-hl" aria-label={`Highlight ${c.name}`} title={c.name} style={{ ["--sw" as string]: c.value || "transparent" }} onMouseDown={(e) => e.preventDefault()} onClick={() => { exec("hiliteColor", c.value || "transparent"); setPop(null); }} />
                ))}
              </div>
            </div>
          )}
        </div>}
        <span className="rt-sep" aria-hidden="true" />
        <Btn label="Bulleted list" on={active.ul} onClick={() => exec("insertUnorderedList")}><ListBullets size={16} /></Btn>
        <Btn label="Numbered list" on={active.ol} onClick={() => exec("insertOrderedList")}><ListNumbers size={16} /></Btn>
        <Btn label="Quote" on={block === "blockquote"} onClick={() => setBlockTag("blockquote")}><Quotes size={16} /></Btn>
        {!compact && <Btn label="Divider" onClick={() => exec("insertHorizontalRule")}><Minus size={16} /></Btn>}
        <span className="rt-sep" aria-hidden="true" />
        <div className="rt-group">
          <Btn label="Link (⌘K)" on={pop === "link"} onClick={() => setPop(pop === "link" ? null : "link")}><LinkSimple size={16} /></Btn>
          {pop === "link" && (
            <div className="rt-pop rt-link">
              <input
                autoFocus
                aria-label="Link address"
                placeholder="https://"
                value={linkUrl}
                onChange={(e) => { setLinkUrl(e.target.value); setNote(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }}
              />
              <button type="button" className="button small primary" onClick={applyLink}>Add</button>
              <button type="button" className="button small" onClick={() => { exec("unlink"); setPop(null); }}>Remove</button>
            </div>
          )}
        </div>
        <div className="rt-group">
          <Btn label="Emoji" on={pop === "emoji"} onClick={() => setPop(pop === "emoji" ? null : "emoji")}><Smiley size={16} /></Btn>
          {pop === "emoji" && (
            <div className="rt-pop rt-emoji">
              {EMOJI.map((g) => (
                <div key={g.label}>
                  <span className="rt-pop-label">{g.label}</span>
                  <div className="rt-emoji-grid">
                    {g.items.map((em) => (
                      <button key={em} type="button" aria-label={`Insert ${em}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { exec("insertText", em); setPop(null); }}>
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <Btn label="Insert image" onClick={() => { refreshState(); imageInput.current?.click(); }}><ImageSquare size={16} /></Btn>
        {onAttach && !onAddVideo && <Btn label="Attach a file" onClick={() => { refreshState(); fileInput.current?.click(); }}><Paperclip size={16} /></Btn>}
        {!compact && (
          <>
            <span className="rt-sep" aria-hidden="true" />
            <Btn label="Clear formatting" onClick={() => exec("removeFormat")}><Eraser size={16} /></Btn>
            <Btn label="Undo" onClick={() => exec("undo")}><ArrowCounterClockwise size={16} /></Btn>
            <Btn label="Redo" onClick={() => exec("redo")}><ArrowClockwise size={16} /></Btn>
          </>
        )}
        {onAttach && onAddVideo && (
          <span className="rt-insert">
            <button type="button" className="rt-pill" title="Attach a PDF, deck, sheet or doc" onMouseDown={(e) => e.preventDefault()} onClick={() => { refreshState(); fileInput.current?.click(); }}>
              <Paperclip size={14} aria-hidden="true" /> File
            </button>
            <button type="button" className="rt-pill" title="Add a YouTube or Vimeo link, or upload a video" onMouseDown={(e) => e.preventDefault()} onClick={() => void addVideo()}>
              <VideoCamera size={14} aria-hidden="true" /> Video
            </button>
          </span>
        )}
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void addImages(f); }} />
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void attach(f); }} />
      </div>
      <div
        ref={ref}
        id={id}
        className="rt-area rt-content"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={hintId}
        aria-invalid={!!error || over}
        data-placeholder={placeholder}
        data-empty={count === 0 && !ref.current?.querySelector("img,hr,li")}
        onInput={emit}
        onBlur={emit}
        onKeyUp={refreshState}
        onMouseUp={refreshState}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={onDrop}
      />
      <div className="rt-foot" id={hintId}>
        {/* hint="" hides the default line (the count stays). */}
        <span>{note || (hint ?? "Headings, colour, lists, links, emoji, images and files. Paste from Docs or Notion keeps the formatting.")}</span>
        <span className={over ? "rt-over" : undefined}>
          {count.toLocaleString("en-US")}/{maxChars.toLocaleString("en-US")}
        </span>
      </div>
    </div>
  );
}

/* ─────────────────────────── viewer ─────────────────────────── */

/** Read-only rich text for LPs. Sanitised again on display; attached documents open from their links. */
export function RichTextView({ html, onOpenDoc, onOpenVideo, className = "" }: { html: string; onOpenDoc?: (docId: string) => void; onOpenVideo?: (videoId: string) => void; className?: string }) {
  const [clean, setClean] = useState<string | null>(null);
  useEffect(() => setClean(sanitizeRichText(html)), [html]);
  if (clean === null) return <div className={`rt-view rt-content ${className}`}>{richTextPlain(html)}</div>;
  return (
    <div
      className={`rt-view rt-content ${className}`}
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest("a[data-doc]");
        if (a && onOpenDoc) {
          e.preventDefault();
          onOpenDoc(a.getAttribute("data-doc") ?? "");
        }
        const v = (e.target as HTMLElement).closest("a[data-video]");
        if (v) {
          e.preventDefault();
          onOpenVideo?.(v.getAttribute("data-video") ?? "");
        }
      }}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
