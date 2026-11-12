"use client";

import { useEffect } from "react";

export function HapticsFeedback() {
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest("button, a, [role='button'], [data-haptic]");
      if (!control) return;

      try {
        if ("vibrate" in navigator) navigator.vibrate(8);
      } catch {
        // Haptics are progressive enhancement; unsupported browsers do nothing.
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  return null;
}
