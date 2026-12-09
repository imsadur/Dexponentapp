"use client";
import { useEffect } from "react";
import { StatusPage } from "@/components/loaders";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="status-shell">
      <StatusPage kind={typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error"} onRetry={retry} errorDigest={error.digest} fullPage />
    </main>
  );
}
