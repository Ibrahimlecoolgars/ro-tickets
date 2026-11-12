"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  optional?: boolean;
};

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
  const [placement, setPlacement] = useState<"above" | "below">("below");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const selected = parseDate(value.split("T")[0]);
    return selected ? new Date(selected.getFullYear(), selected.getMonth(), 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  });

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
    const updatePlacement = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const estimatedHeight = 360;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setPlacement(spaceBelow < estimatedHeight + 16 && spaceAbove > spaceBelow ? "above" : "below");
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const todayKey = dateKey(new Date());
  const displayDate = selectedDate ? dateFormatter.format(selectedDate) : "";

  function chooseDate(date: Date) {
    const nextDate = dateKey(date);
    onChange(nextDate);
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setOpen(false);
  }

  function changeTime(time: string) {
    if (datePart) onChange(datePart + "T" + time);
  }

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_148px]">
      <div className="relative min-w-0">
        <button
          type="button"
          ref={triggerRef}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(16,17,38,0.03)] transition hover:border-slate-300 focus:outline-none focus:ring-4 focus:ring-violet-500/10 ${open ? "border-violet-400 ring-4 ring-violet-500/10" : "border-slate-200"}`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><CalendarDays size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[.12em] text-slate-400">Date de l'événement</span>
            <span className={`mt-0.5 block truncate text-sm font-semibold capitalize ${displayDate ? "text-slate-900" : "text-slate-400"}`}>{displayDate || placeholder}</span>
          </span>
          <ChevronRight size={17} className={`shrink-0 text-slate-400 transition ${open ? "rotate-90" : ""}`} />
        </button>

        {open && (
          <div ref={popoverRef} role="dialog" aria-label="Choisir une date" className={`absolute left-0 z-[80] w-[min(340px,calc(100vw-2rem))] max-h-[min(420px,calc(100dvh-2rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_20px_60px_rgba(20,20,50,0.18)] ${placement === "above" ? "bottom-[calc(100%+10px)]" : "top-[calc(100%+10px)]"}`}>
            <div className="flex items-center justify-between gap-3">
              <button type="button" aria-label="Mois précédent" onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"><ChevronLeft size={18} /></button>
              <p className="text-sm font-bold capitalize text-slate-900">{monthFormatter.format(visibleMonth)}</p>
              <button type="button" aria-label="Mois suivant" onClick={() => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"><ChevronRight size={18} /></button>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1">
              {weekdays.map((day) => <span key={day} className="py-2 text-center text-[11px] font-bold uppercase text-slate-400">{day}</span>)}
              {days.map((day, index) => day ? (
                <button key={dateKey(day)} type="button" onClick={() => chooseDate(day)} aria-label={dateFormatter.format(day)} aria-pressed={dateKey(day) === datePart} className={`h-10 rounded-xl text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-violet-500 ${dateKey(day) === datePart ? "bg-violet-700 font-bold text-white shadow-sm" : dateKey(day) === todayKey ? "bg-violet-50 font-bold text-violet-800" : "text-slate-700 hover:bg-slate-100"}`}>{day.getDate()}</button>
              ) : <span key={`empty-${index}`} />)}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
              <button type="button" onClick={() => chooseDate(new Date())} className="text-xs font-bold text-violet-700 hover:text-violet-900">Aujourd'hui</button>
              {optional && <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="text-xs font-medium text-slate-500 hover:text-rose-600">Effacer</button>}
            </div>
          </div>
        )}
      </div>

      <label className="block min-w-0">
        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[.12em] text-slate-400">Heure</span>
        <span className="flex min-h-[52px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 shadow-[0_1px_2px_rgba(16,17,38,0.03)] transition focus-within:border-violet-400 focus-within:ring-4 focus-within:ring-violet-500/10">
          <Clock3 size={17} className="shrink-0 text-slate-400" />
          <input type="time" value={timePart || ""} disabled={!datePart} onChange={(event) => changeTime(event.target.value)} aria-label="Heure de l'événement" className="min-w-0 w-full border-0 bg-transparent p-0 text-sm font-semibold text-slate-900 outline-none disabled:cursor-not-allowed disabled:text-slate-300" />
        </span>
        {!datePart && <span className="mt-1 block text-[10px] text-slate-400">Choisis d'abord une date</span>}
      </label>
    </div>
  );
}
