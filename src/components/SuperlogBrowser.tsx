"use client";

/**
 * Browser side of Superlog: errors with breadcrumbs, page loads, Web Vitals
 * and fetch traces. The key is public by design (it can only ingest), so it
 * comes from NEXT_PUBLIC_SUPERLOG_INGEST_KEY, never SUPERLOG_INGEST_KEY.
 */
import { init } from "@superlog/browser";

const ingestKey = process.env.NEXT_PUBLIC_SUPERLOG_INGEST_KEY;

if (typeof window !== "undefined" && ingestKey) {
  init({
    service: "shortsmaking-web",
    ingestKey,
    endpoint: "https://superlog.sh/api/ingest",
    environment: process.env.NODE_ENV,
  });
}

export default function SuperlogBrowser() {
  return null;
}
