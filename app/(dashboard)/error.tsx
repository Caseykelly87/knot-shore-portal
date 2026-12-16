"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  // retry asks the server for the segment again and re-renders it;
  // reset would only re-render what already failed.
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[dashboard error] server component render failed", {
      message: error.message,
      stack: error.stack,
      digest: error.digest,
      name: error.name,
    });
  }, [error]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 text-center space-y-4">
      <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
        Dashboard didn&apos;t load
      </h1>
      <p className="text-muted-foreground">
        The dashboard hit an error while fetching the chain summary. Try again,
        or read about the project while the data is unavailable.
      </p>
      {error.digest ? (
        <p className="font-mono text-xs text-muted-foreground">
          Digest: {error.digest}
        </p>
      ) : null}
      <div className="flex items-center justify-center gap-4 pt-2">
        <button
          onClick={() => retry()}
          className="rounded-md bg-brand-deep-navy px-4 py-2 text-sm font-medium text-brand-salt-white hover:opacity-90"
        >
          Try again
        </button>
        <Link
          href="/about"
          className="text-sm underline text-muted-foreground hover:text-foreground"
        >
          About the project
        </Link>
      </div>
    </div>
  );
}
