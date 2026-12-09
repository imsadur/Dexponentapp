"use client";
import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { BlockGridBackground } from "./status-art";
import { BRAND } from "@/brand";

/**
 * 404: "4 0 4" where the 0 is a DTF allocation ring with one slice missing. Minimal: title,
 * one line and a single way home. Works full-screen (real 404) and inside the app (preview).
 */

const RING_R = 80;
const RING_C = 2 * Math.PI * RING_R;
const SLICES = [
  { share: 0.38, className: "nf-slice a" },
  { share: 0.27, className: "nf-slice b" },
  { share: 0.23, className: "nf-slice c" },
];
const GAP = 0.014;

/** Logo + wordmark in the top-left of full-screen error pages (404, route errors, offline). */
export function ErrorBrand() {
  return (
    <Link href="/" className="err-brand" aria-label="Dexponent home">
      <img src={BRAND.logo} alt="" width={24} height={24} />
      <span>Dexponent</span>
    </Link>
  );
}

export function NotFoundView({ inApp = false }: { inApp?: boolean; path?: string }) {
  let offset = 0;
  return (
    <section className={`err-page nf ${inApp ? "in-app" : "full"}`} aria-labelledby="nf-title">
      <BlockGridBackground />
      {!inApp && <ErrorBrand />}
      <div className="nf-digits" aria-hidden="true">
        <span>4</span>
        <svg className="nf-ring" viewBox="0 0 200 200">
          <circle className="nf-track" cx="100" cy="100" r={RING_R} />
          {SLICES.map((s) => {
            const el = <circle key={s.className} className={s.className} cx="100" cy="100" r={RING_R} strokeDasharray={`${(s.share - GAP) * RING_C} ${RING_C}`} strokeDashoffset={-offset * RING_C} />;
            offset += s.share;
            return el;
          })}
          <circle className="nf-slice missing" cx="100" cy="100" r={RING_R} strokeDasharray={`${(1 - offset - GAP) * RING_C} ${RING_C}`} strokeDashoffset={-offset * RING_C} />
        </svg>
        <span>4</span>
      </div>
      <h1 id="nf-title">Page not found</h1>
      <p>This page isn&apos;t part of any DTF we know. The link may be old, or the page has moved.</p>
      <Link className="button primary" href="/app/dashboard/">
        <ArrowLeft size={15} /> Back to home
      </Link>
    </section>
  );
}
