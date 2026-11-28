"use client";

import { useState } from "react";

export function CopyReferenceButton({ reference }: { reference: string }) {
  const [copied, setCopied] = useState(false);

  async function copyReference() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={copyReference}
      className="inline-flex min-h-10 items-center rounded-full border border-white/15 px-4 py-2 text-xs font-bold text-white/80 transition hover:border-violet-300/60 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"
    >
      {copied ? "Référence copiée" : "Copier la référence"}
    </button>
  );
}
