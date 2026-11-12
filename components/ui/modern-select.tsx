"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type ModernSelectOption = { value: string; label: string; disabled?: boolean };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: ModernSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
};

export function ModernSelect({ value, onChange, options, placeholder = "Sélectionner…", disabled = false, ariaLabel, className = "", compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef(options);
  const onChangeRef = useRef(onChange);
  optionsRef.current = options;
  onChangeRef.current = onChange;
  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = triggerRef.current?.getBoundingClientRect();
        if (!bounds) return;
        const viewportWidth = document.documentElement.clientWidth;
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const width = Math.min(Math.max(bounds.width, 220), viewportWidth - 24);
        const left = Math.max(12, Math.min(bounds.left, viewportWidth - width - 12));
        const below = viewportHeight - bounds.bottom - 8;
        const above = bounds.top - 8;
        const maxHeight = Math.max(120, Math.min(320, Math.max(below, above) - 8));
        const top = below >= Math.min(240, maxHeight) || below >= above ? bounds.bottom + 6 : Math.max(8, bounds.top - Math.min(320, above) - 6);
        setRect({ top, left, width, maxHeight });
      });
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex(i => Math.min(options.length - 1, i + 1)); }
      if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(i => Math.max(0, i - 1)); }
      if (event.key === "Enter" && menuRef.current) {
        event.preventDefault();
        const option = optionsRef.current[activeIndex];
        if (option && !option.disabled) { onChangeRef.current(option.value); setOpen(false); }
      }
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open, activeIndex]);

  const menu = open && rect && mounted ? createPortal(
    <div ref={menuRef} role="listbox" aria-label={ariaLabel || placeholder} className="fixed z-[1100] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_55px_rgba(15,23,42,.2)]" style={{ top: rect.top, left: rect.left, width: rect.width, maxHeight: rect.maxHeight }}>
      {options.map((option, index) => (
        <button key={option.value} type="button" role="option" aria-selected={option.value === value} disabled={option.disabled} onMouseEnter={() => setActiveIndex(index)} onClick={() => { onChange(option.value); setOpen(false); }} className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${option.value === value ? "bg-violet-50 font-bold text-violet-800" : index === activeIndex ? "bg-slate-50 text-slate-900" : "text-slate-700 hover:bg-slate-50"}`}>
          <span className="min-w-0 break-words">{option.label}</span>
          {option.value === value && <Check size={16} className="shrink-0" />}
        </button>
      ))}
    </div>,
    document.body
  ) : null;

  return (
    <>
      <button ref={triggerRef} type="button" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => { setActiveIndex(Math.max(0, selectedIndex)); setOpen(v => !v); }} className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 text-left text-sm text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,.03)] outline-none transition hover:border-slate-300 focus:border-violet-400 focus:ring-4 focus:ring-violet-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60 ${compact ? "min-h-9 px-3" : "py-2.5"} ${className}`}>
        <span className={`min-w-0 truncate ${selected ? "font-semibold" : "text-slate-400"}`}>{selected?.label || placeholder}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {menu}
    </>
  );
}
