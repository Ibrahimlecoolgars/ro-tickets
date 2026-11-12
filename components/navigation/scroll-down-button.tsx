"use client";

import { ArrowDown } from "lucide-react";

export function ScrollDownButton() {
  function scrollToNextSection() {
    const start = window.scrollY;
    const distance = Math.min(
      Math.round(window.innerHeight * 0.8),
      document.documentElement.scrollHeight - window.innerHeight - start
    );

    if (distance <= 0) return;

    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420;

    if (duration === 0) {
      window.scrollTo(0, start + distance);
      return;
    }

    const startedAt = performance.now();
    const easeOutCubic = (progress: number) => 1 - Math.pow(1 - progress, 3);

    function animate(now: number) {
      const progress = Math.min((now - startedAt) / duration, 1);
      window.scrollTo(0, start + distance * easeOutCubic(progress));
      if (progress < 1) window.requestAnimationFrame(animate);
    }

    window.requestAnimationFrame(animate);
  }

  return (
    <button
      type="button"
      aria-label="Descendre pour voir les autres événements"
      title="Voir les événements suivants"
      onClick={scrollToNextSection}
      className="fixed bottom-6 right-6 z-50 inline-flex cursor-pointer items-center gap-2 rounded-full border border-violet-200 bg-white/95 px-4 py-3 text-sm font-bold text-violet-800 shadow-[0_8px_28px_rgba(76,29,149,0.18)] backdrop-blur transition-[transform,box-shadow,background-color,border-color] duration-150 ease-out hover:-translate-y-1 hover:scale-[1.04] hover:border-violet-400 hover:bg-violet-50 hover:shadow-[0_12px_34px_rgba(124,58,237,0.28)] active:translate-y-0 active:scale-95 active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2"
    >
      <span>Voir la suite</span>
      <ArrowDown className="animate-bounce" size={18} strokeWidth={2.5} aria-hidden="true" />
    </button>
  );
}
