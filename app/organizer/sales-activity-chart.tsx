"use client";

import { useMemo, useState } from "react";

type SalesPoint = { day: string; ticketCount: number; orderCount: number };

const ranges = [
  { label: "7 jours", days: 7 },
  { label: "30 jours", days: 30 },
  { label: "90 jours", days: 90 },
] as const;

function shortDate(day: string, withYear = false) {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "2-digit" } : {}),
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, date)));
}

export function SalesActivityChart({ data }: { data: SalesPoint[] }) {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [metric, setMetric] = useState<"tickets" | "orders">("tickets");

  const points = useMemo(() => data.slice(-range), [data, range]);
  const values = points.map((point) => metric === "tickets" ? point.ticketCount : point.orderCount);
  const total = values.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(1, ...values);
  const width = 720;
  const height = 250;
  const left = 12;
  const right = 12;
  const top = 20;
  const bottom = 34;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const coords = values.map((value, index) => ({
    x: left + (values.length <= 1 ? plotWidth / 2 : index * plotWidth / (values.length - 1)),
    y: top + plotHeight - (value / peak) * plotHeight,
    value,
    day: points[index]?.day ?? "",
  }));
  const line = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const area = coords.length ? `${line} L ${coords[coords.length - 1].x} ${top + plotHeight} L ${coords[0].x} ${top + plotHeight} Z` : "";
  const nonZeroDays = values.filter((value) => value > 0).length;

  return (
    <section className="mt-8 overflow-hidden rounded-[1.7rem] border border-slate-200/80 bg-white shadow-sm" aria-labelledby="sales-chart-title">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:px-7 sm:py-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.2em] text-violet-700">Activité commerciale</p>
          <h2 id="sales-chart-title" className="mt-2 text-xl font-black tracking-tight text-[#111326] sm:text-2xl">Évolution des ventes</h2>
          <p className="mt-1 text-xs text-slate-500">Commandes payées · fuseau horaire de Dakar</p>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Période du graphique">
          {ranges.map((item) => (
            <button key={item.days} type="button" onClick={() => setRange(item.days)}
              aria-pressed={range === item.days}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${range === item.days ? "bg-[#111326] text-white" : "border border-slate-200 text-slate-600 hover:border-violet-300 hover:text-violet-700"}`}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-end sm:px-7">
        <div>
          <p className="text-xs font-semibold text-slate-500">{metric === "tickets" ? "Billets vendus sur la période" : "Commandes payées sur la période"}</p>
          <p className="mt-1 text-3xl font-black tabular-nums tracking-tight text-[#111326]">{total.toLocaleString("fr-FR")}</p>
          <p className="mt-1 text-xs text-slate-400">{nonZeroDays} jour{nonZeroDays > 1 ? "s" : ""} avec activité</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 p-1" aria-label="Indicateur affiché">
          <button type="button" aria-pressed={metric === "tickets"} onClick={() => setMetric("tickets")}
            className={`rounded-lg px-3 py-2 text-xs font-bold ${metric === "tickets" ? "bg-violet-50 text-violet-800" : "text-slate-500"}`}>Billets</button>
          <button type="button" aria-pressed={metric === "orders"} onClick={() => setMetric("orders")}
            className={`rounded-lg px-3 py-2 text-xs font-bold ${metric === "orders" ? "bg-violet-50 text-violet-800" : "text-slate-500"}`}>Commandes</button>
        </div>
      </div>

      <div className="px-3 pb-4 sm:px-6">
        {total === 0 ? (
          <div className="flex min-h-52 items-center justify-center rounded-2xl bg-slate-50 px-6 text-center">
            <div><p className="font-bold text-slate-700">Aucune vente confirmée sur cette période</p><p className="mt-1 text-xs text-slate-500">Les ventes apparaîtront ici après confirmation du paiement.</p></div>
          </div>
        ) : (
          <div className="w-full">
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Graphique de ${metric === "tickets" ? "billets vendus" : "commandes payées"} sur ${range} jours`} className="block h-auto w-full overflow-visible">
              {[0, 0.5, 1].map((fraction) => {
                const y = top + plotHeight * fraction;
                return <g key={fraction}><line x1={left} x2={width - right} y1={y} y2={y} stroke="#e8e8f0" strokeDasharray="4 6" /><text x={left} y={y - 6} fill="#9aa0b1" fontSize="10">{Math.round(peak * (1 - fraction))}</text></g>;
              })}
              <defs><linearGradient id="sales-area-gradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6d42e8" stopOpacity=".22" /><stop offset="100%" stopColor="#6d42e8" stopOpacity="0" /></linearGradient></defs>
              <path d={area} fill="url(#sales-area-gradient)" />
              <path d={line} fill="none" stroke="#6d42e8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              {coords.map((point) => <circle key={point.day} cx={point.x} cy={point.y} r={point.value ? 4.5 : 2} fill={point.value ? "#6d42e8" : "#c9c4dc"} stroke="white" strokeWidth="2"><title>{shortDate(point.day, true)} : {point.value} {metric === "tickets" ? "billet(s)" : "commande(s)"}</title></circle>)}
              {coords.filter((_, index) => index === 0 || index === coords.length - 1 || index === Math.floor(coords.length / 2)).map((point) => <text key={`label-${point.day}`} x={point.x} y={height - 8} fill="#8990a2" fontSize="10" textAnchor={point.x === left ? "start" : point.x > width / 2 ? "end" : "middle"}>{shortDate(point.day)}</text>)}
            </svg>
          </div>
        )}
      </div>
    </section>
  );
}
