"use client";

import { useEffect, useId, useRef, useState } from "react";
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
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;
  const enabledOptions = options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0);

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
        const maxHeight = Math.max(120, Math.min(360, Math.max(below, above) - 8));
        const openBelow = below >= Math.min(220, maxHeight) || below >= above;
        const top = openBelow ? Math.min(viewportHeight - maxHeight - 8, bounds.bottom + 6) : Math.max(8, bounds.top - Math.min(360, maxHeight) - 6);
        setRect({ top, left, width, maxHeight });
      });
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    document.addEventListener("pointerdown", outside);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  useEffect(() => {
    if (open && rect) menuRef.current?.focus();
  }, [open, rect]);

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus());
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  }

  function moveActive(direction: 1 | -1) {
    if (!enabledOptions.length) return;
    const current = enabledOptions.indexOf(activeIndex);
    const next = current < 0 ? (direction === 1 ? enabledOptions[0] : enabledOptions[enabledOptions.length - 1]) : enabledOptions[(current + direction + enabledOptions.length) % enabledOptions.length];
    setActiveIndex(next);
    requestAnimationFrame(() => document.getElementById(\`${id}-option-\${next}\`)?.scrollIntoView({ block: "nearest" }));
  }

  function onTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        setActiveIndex(selectedIndex >= 0 && !options[selectedIndex]?.disabled ? selectedIndex : enabledOptions[0] ?? 0);
        setOpen(true);
      } else if (event.key === "ArrowDown") moveActive(1);
      else if (event.key === "ArrowUp") moveActive(-1);
      else choose(activeIndex);
    }
  }

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); moveActive(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); moveActive(-1); }
    else if (event.key === "Home") { event.preventDefault(); if (enabledOptions.length) setActiveIndex(enabledOptions[0]); }
    else if (event.key === "End") { event.preventDefault(); if (enabledOptions.length) setActiveIndex(enabledOptions[enabledOptions.length - 1]); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(activeIndex); }
    else if (event.key === "Tab") close(false);
  }

  const menu = open && rect && mounted ? createPortal(
    <div ref={menuRef} id={\`${id}-listbox\`} role="listbox" aria-label={ariaLabel || placeholder} aria-activedescendant={\`${id}-option-\${activeIndex}\`} tabIndex={0} onKeyDown={onMenuKeyDown}
      className="fixed z-[1100] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_55px_rgba(15,23,42,.2)] outline-none focus:ring-2 focus:ring-violet-500/30"
      style={{ top: rect.top, left: rect.left, width: rect.width, maxHeight: rect.maxHeight }}>
      {options.map((option, index) => (
        <div key={option.value} id={\`${id}-option-\${index}\`} role="option" aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
          onPointerMove={() => !option.disabled && setActiveIndex(index)} onClick={() => choose(index)}
          className={\`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition \${option.disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"} \${option.value === value ? "bg-violet-50 font-bold text-violet-800" : index === activeIndex ? "bg-slate-100 text-slate-950" : "text-slate-700 hover:bg-slate-50"}\`}>
          <span className="min-w-0 break-words">{option.label}</span>
          {option.value === value && <Check size={16} aria-hidden="true" className="shrink-0" />}
        </div>
      ))}
      {!options.length && <p className="px-3 py-4 text-sm text-slate-500">Aucune option disponible.</p>}
    </div>,
    document.body
  ) : null;

  return (
    <>
      <button ref={triggerRef} type="button" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-controls={open ? \`${id}-listbox\` : undefined} aria-expanded={open}
        onClick={() => {
          if (open) close(false);
          else { setActiveIndex(selectedIndex >= 0 && !options[selectedIndex]?.disabled ? selectedIndex : enabledOptions[0] ?? 0); setOpen(true); }
        }}
        onKeyDown={onTriggerKeyDown}
        className={\`flex min-h-12 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 text-left text-sm text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,.03)] outline-none transition hover:border-slate-300 focus-visible:border-violet-500 focus-visible:ring-4 focus-visible:ring-violet-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60 \${compact ? "min-h-10 px-3" : "py-2.5"} \${className}\`}>
        <span className={\`min-w-0 truncate \${selected ? "font-semibold" : "text-slate-400"}\`}>{selected?.label || placeholder}</span>
        <ChevronDown size={16} aria-hidden="true" className={\`shrink-0 text-slate-400 transition \${open ? "rotate-180" : ""}\`} />
      </button>
      {menu}
    </>
  );
}
