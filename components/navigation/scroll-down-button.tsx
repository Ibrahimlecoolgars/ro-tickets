"use client";

import { ArrowDown } from "lucide-react";

export function ScrollDownButton() {
  return (
    <button
      type="button"
      aria-label="Descendre pour voir les autres événements"
      title="Voir les événements suivants"
      onClick={() => {
        window.scrollBy({
          top: Math.round(window.innerHeight * 0.75),
          behavior: "smooth",
        });
      }}
      className="fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/95 px-4 py-3 text-sm font-bold text-violet-800 shadow-[0_8px_28px_rgba(76,29,149,0.18)] backdrop-blur transition-all duration-200 hover:-translate-y-1 hover:border-violet-400 hover:bg-violet-50 hover:shadow-[0_12px_34px_rgba(124,58,237,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2"
    >
      <span>Voir la suite</span>
      <ArrowDown size={18} strokeWidth={2.5} aria-hidden="true" />
    </button>
  );
}
