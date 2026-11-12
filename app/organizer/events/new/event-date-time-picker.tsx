"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, X } from "lucide-react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  optional?: boolean;
};

type PopoverPosition = { top: number; left: number; width: number; maxHeight: number; mobile: boolean };

const weekdays = ["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"];
const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const dateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

export function EventDateTimePicker({ value, onChange, placeholder = "Choisir une date", optional = false }: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const selected = parseDate(value.split("T")[0]);
    return selected ? new Date(selected.getFullYear(), selected.getMonth(), 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  });

  useEffect(() => setMounted(true), []);

  const [datePart, timePart] = value ? value.split("T") : ["", ""];
  const selectedDate = parseDate(datePart);
  const days = useMemo(() => {
    const first = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), i + 1))];
  }, [visibleMonth]);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const updatePosition = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = triggerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const viewportWidth = document.documentElement.clientWidth;
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const mobile = viewportWidth < 640;
        if (mobile) {
          setPosition({ top: 0, left: 0, width: viewportWidth, maxHeight: Math.max(260, viewportHeight - 16), mobile: true });
          return;
        }
        const width = Math.min(340, viewportWidth - 32);
        const estimatedHeight = 350;
        const gap = 8;
        const spaceBelow = viewportHeight - rect.bottom - gap;
        const spaceAbove = rect.top - gap;
        const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
        const maxHeight = Math.max(220, Math.min(420, (openAbove ? spaceAbove : spaceBelow) - 8));
        const left = Math.max(16, Math.min(rect.left, viewportWidth - width - 16));
        const top = openAbove
          ? Math.max(8, rect.top - Math.min(estimatedHeight, maxHeight) - gap)
          : Math.min(viewportHeight - 8, rect.bottom + gap);
        setPosition({ top, left, width, maxHeight, mobile: false });
      });
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const todayKey = dateKey(new Date());
  const displayDate = selectedDate ? dateFormatter.format(selectedDate) : "";

  function chooseDate(date: Date) {
    onChange(dateKey(date));
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setOpen(false);
  }

  function changeTime(raw: string) {
    if (!datePart) return;
    const digits = raw.replace(/\\D/g, "").slice(0, 4);
    const formatted = digits.length > 2 ? digits.slice(0, 2) + ":" + digits.slice(2) : digits;
    onChange(datePart + "T" + formatted);
  }

  const calendar = open && position && mounted ? createPortal(
    position.mobile ? (
      <div className="fixed inset-0 z-[1000] flex items-end bg-slate-950/35 p-2 sm:hidden" role="presentation">
        <div ref={popoverRef} role="dialog" aria-modal="true" aria-label="Choisir une date" className="w-full overflow-y-auto rounded-[26px] border border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_24px_80px_rgba(15,23,42,.25)]" style={{ maxHeight: position.maxHeight }}>
          <div className="mb-3 flex items-center justify-between">
            <div><p className="text-[11px] font-bold uppercase tracking-[.14em] text-violet-700">Date de l'événement</p><p className="mt-1 text-base font-bold text-slate-900">Choisir une date</p></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600"><X size={18} /></button>
          </div>
          <CalendarContents visibleMonth={visibleMonth} setVisibleMonth={setVisibleMonth} days={days} datePart={datePart} todayKey={todayKey} onChoose={chooseDate} optional={optional} onClear={() => { onChange(""); setOpen(false); }} />
        </div>
      </div>
    ) : (
      <div ref={popoverRef} role="dialog" aria-label="Choisir une date" className="fixed z-[1000] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_20px_60px_rgba(20,20,50,0.22)]" style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}>
        <CalendarContents visibleMonth={visibleMonth} setVisibleMonth={setVisibleMonth} days={days} datePart={datePart} todayKey={todayKey} onChoose={chooseDate} optional={optional} onClear={() => { onChange(""); setOpen(false); }} />
      </div>
    ),
    document.body
  ) : null;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_148px]">
      <div className="min-w-0">
        <button type="button" ref={triggerRef} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setPosition(null); setOpen((current) => !current); }} className={`flex min-h-[56px] w-full min-w-0 items-center gap-3 rounded-xl border bg-white px-3.5 py-3 text-left transition hover:border-slate-300 focus:outline-none focus:ring-4 focus:ring-violet-500/10 sm:px-4 ${open ? "border-violet-400 ring-4 ring-violet-500/10" : "border-slate-200"}`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><CalendarDays size={18} /></span>
          <span className="min-w-0 flex-1"><span className="block text-[10px] font-bold uppercase tracking-[.12em] text-slate-400">Date de l'événement</span><span className={`mt-0.5 block break-words text-sm font-semibold capitalize leading-5 ${displayDate ? "text-slate-900" : "text-slate-400"}`}>{displayDate || placeholder}</span></span>
          <ChevronRight size={17} className={`shrink-0 text-slate-400 transition ${open ? "rotate-90" : ""}`} />
        </button>
      </div>
      <label className="block min-w-0">
        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[.12em] text-slate-400">Heure</span>
        <span className="flex min-h-[56px] min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 transition focus-within:border-violet-400 focus-within:ring-4 focus-within:ring-violet-500/10">
          <Clock3 size={17} className="shrink-0 text-slate-400" />
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={5}
            placeholder="18:30"
            value={timePart || ""}
            disabled={!datePart}
            onChange={(event) => changeTime(event.target.value)}
            onBlur={() => {
              if (!datePart || !timePart) return;
              const match = /^(\\d{1,2}):(\\d{2})$/.exec(timePart);
              if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) onChange(datePart + "T");
              else onChange(datePart + "T" + match[1].padStart(2, "0") + ":" + match[2]);
            }}
            aria-label="Heure de l'événement au format heures minutes"
            className="min-w-0 w-full border-0 bg-transparent p-0 text-base font-semibold tabular-nums text-slate-900 outline-none placeholder:text-slate-300 focus:ring-0 disabled:cursor-not-allowed disabled:text-slate-300"
          />
        </span>
        {!datePart && <span className="mt-1 block text-[10px] text-slate-400">Choisis d'abord une date</span>}
      </label>
      {calendar}
    </div>
  );
}

function CalendarContents({ visibleMonth, setVisibleMonth, days, datePart, todayKey, onChoose, optional, onClear }: {
  visibleMonth: Date;
  setVisibleMonth: React.Dispatch<React.SetStateAction<Date>>;
  days: Array<Date | null>;
  datePart: string;
  todayKey: string;
  onChoose: (date: Date) => void;
  optional: boolean;
  onClear: () => void;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <button type="button" aria-label="Mois précédent" onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100"><ChevronLeft size={18} /></button>
        <p className="text-sm font-bold capitalize text-slate-900">{monthFormatter.format(visibleMonth)}</p>
        <button type="button" aria-label="Mois suivant" onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100"><ChevronRight size={18} /></button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {weekdays.map((day) => <span key={day} className="py-2 text-center text-[11px] font-bold uppercase text-slate-400">{day}</span>)}
        {days.map((day, index) => day ? <button key={dateKey(day)} type="button" onClick={() => onChoose(day)} aria-label={dateFormatter.format(day)} aria-pressed={dateKey(day) === datePart} className={`min-h-10 rounded-xl text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-violet-500 ${dateKey(day) === datePart ? "bg-violet-700 text-white shadow-sm" : dateKey(day) === todayKey ? "bg-violet-50 text-violet-800" : "text-slate-700 hover:bg-slate-100"}`}>{day.getDate()}</button> : <span key={`empty-${index}`} />)}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
        <button type="button" onClick={() => onChoose(new Date())} className="text-xs font-bold text-violet-700 hover:text-violet-900">Aujourd'hui</button>
        {optional && <button type="button" onClick={onClear} className="text-xs font-medium text-slate-500 hover:text-rose-600">Effacer</button>}
      </div>
    </>
  );
}
