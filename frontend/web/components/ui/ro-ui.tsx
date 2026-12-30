import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "coral" | "lime";
type ButtonSize = "sm" | "md" | "lg";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-[#17152b] text-white shadow-sm hover:bg-violet-800 focus-visible:ring-violet-300",
  secondary: "bg-violet-50 text-violet-800 hover:bg-violet-100 focus-visible:ring-violet-200",
  outline: "border border-slate-200 bg-white text-slate-800 hover:border-violet-300 hover:bg-violet-50/60 focus-visible:ring-violet-200",
  ghost: "bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-950 focus-visible:ring-slate-200",
  danger: "bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-200",
  coral: "bg-[#ff713d] text-[#17152b] shadow-sm hover:bg-[#ff875c] focus-visible:ring-orange-200",
  lime: "bg-[#d9f36a] text-[#17152b] shadow-sm hover:bg-[#c8e95a] focus-visible:ring-lime-200",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3.5 text-xs",
  md: "min-h-11 px-5 text-sm",
  lg: "min-h-[3.25rem] px-6 py-3.5 text-sm",
};

function buttonClass(variant: ButtonVariant, size: ButtonSize, className = "") {
  return [
    "inline-flex items-center justify-center gap-2 rounded-xl font-bold transition duration-200 focus-visible:outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:opacity-50",
    buttonVariants[variant],
    buttonSizes[size],
    className,
  ].filter(Boolean).join(" ");
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  disabled,
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof Link>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} {...props} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

type BadgeTone = "neutral" | "violet" | "success" | "warning" | "danger" | "info" | "coral" | "lime";
const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-slate-200 bg-slate-100 text-slate-700",
  violet: "border-violet-200 bg-violet-50 text-violet-800",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-rose-200 bg-rose-50 text-rose-800",
  info: "border-sky-200 bg-sky-50 text-sky-800",
  coral: "border-orange-200 bg-orange-50 text-orange-800",
  lime: "border-lime-200 bg-lime-50 text-lime-900",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      {...props}
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold leading-4",
        badgeTones[tone],
        className,
      ].filter(Boolean).join(" ")}
    >
      {children}
    </span>
  );
}

export function Card({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <section
      {...props}
      className={[
        "rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_28px_rgba(17,19,38,.045)]",
        className,
      ].filter(Boolean).join(" ")}
    >
      {children}
    </section>
  );
}

export function Alert({
  tone = "info",
  role,
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { tone?: "info" | "success" | "warning" | "danger" }) {
  const tones = {
    info: "border-sky-200 bg-sky-50 text-sky-950",
    success: "border-emerald-200 bg-emerald-50 text-emerald-950",
    warning: "border-amber-200 bg-amber-50 text-amber-950",
    danger: "border-rose-200 bg-rose-50 text-rose-950",
  };
  return (
    <div
      {...props}
      role={role ?? (tone === "danger" ? "alert" : "status")}
      className={[
        "rounded-xl border px-4 py-3 text-sm leading-6",
        tones[tone],
        className,
      ].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}

export function Progress({
  value,
  label,
  helper,
  className = "",
}: {
  value: number | null;
  label?: string;
  helper?: string;
  className?: string;
}) {
  const safeValue = typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : null;
  return (
    <div className={className}>
      {(label || helper) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          {label ? <span className="font-semibold text-slate-700">{label}</span> : <span />}
          {helper ? <span className="tabular-nums text-slate-500">{helper}</span> : null}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label ?? "Progression"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safeValue ?? undefined}
        className="h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={[
            "h-full rounded-full bg-violet-600",
            safeValue === null ? "w-1/3 animate-pulse" : "transition-[width] duration-500",
          ].join(" ")}
          style={safeValue === null ? undefined : { width: safeValue + "%" }}
        />
      </div>
    </div>
  );
}

export function Steps({
  items,
  current,
  className = "",
}: {
  items: Array<{ label: string; description?: string }>;
  current: number;
  className?: string;
}) {
  return (
    <ol className={["grid gap-3 sm:grid-cols-3", className].filter(Boolean).join(" ")}>
      {items.map((item, index) => {
        const complete = index < current;
        const active = index === current;
        return (
          <li key={item.label} aria-current={active ? "step" : undefined} className="flex min-w-0 items-start gap-3">
            <span className={[
              "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black",
              complete ? "bg-emerald-100 text-emerald-800" : active ? "bg-violet-700 text-white" : "bg-slate-100 text-slate-500",
            ].join(" ")}>
              {complete ? "✓" : index + 1}
            </span>
            <span className="min-w-0">
              <span className={["block text-sm font-bold", active ? "text-slate-950" : "text-slate-600"].join(" ")}>{item.label}</span>
              {item.description ? <span className="mt-0.5 block text-xs leading-5 text-slate-500">{item.description}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function StatCard({
  label,
  value,
  detail,
  icon,
  accent = "violet",
  className = "",
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: ReactNode;
  accent?: "violet" | "coral" | "lime" | "blue";
  className?: string;
}) {
  const accents = {
    violet: "bg-violet-50 text-violet-700",
    coral: "bg-orange-50 text-orange-700",
    lime: "bg-lime-100 text-lime-900",
    blue: "bg-sky-50 text-sky-700",
  };
  return (
    <Card className={["p-5 sm:p-6", className].filter(Boolean).join(" ")}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        {icon ? <span className={["flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black", accents[accent]].join(" ")}>{icon}</span> : null}
      </div>
      <p className="mt-5 break-words text-[clamp(1.5rem,2.5vw,2.1rem)] font-black leading-tight tracking-[-.055em] text-[#111326]">{value}</p>
      {detail ? <p className="mt-3 text-[11px] font-medium text-slate-400">{detail}</p> : null}
    </Card>
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={[
        "rt-input",
        className,
      ].filter(Boolean).join(" ")}
    />
  );
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={[
        "rt-input min-h-28 resize-y",
        className,
      ].filter(Boolean).join(" ")}
    />
  );
}

export function Checkbox({
  label,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  return (
    <label className={["inline-flex cursor-pointer items-start gap-2.5 text-sm text-slate-700", className].join(" ")}>
      <input {...props} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-violet-700 focus-visible:ring-4 focus-visible:ring-violet-100" />
      {label ? <span>{label}</span> : null}
    </label>
  );
}

export function Switch({
  label,
  description,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: string }) {
  return (
    <label className={["flex cursor-pointer items-center justify-between gap-4", className].join(" ")}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-800">{label}</span>
        {description ? <span className="mt-0.5 block text-xs leading-5 text-slate-500">{description}</span> : null}
      </span>
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input {...props} type="checkbox" className="peer sr-only" />
        <span aria-hidden="true" className="absolute inset-0 rounded-full bg-slate-300 transition peer-checked:bg-violet-700 peer-focus-visible:ring-4 peer-focus-visible:ring-violet-100" />
        <span aria-hidden="true" className="absolute left-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon = "✦",
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="px-6 py-14 text-center sm:px-8">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-xl font-black text-violet-700">{icon}</span>
      <h3 className="mt-5 text-lg font-black tracking-tight text-[#111326]">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">{description}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={["flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className].filter(Boolean).join(" ")}>
      <div className="min-w-0">
        {eyebrow ? <p className="text-[10px] font-black uppercase tracking-[.22em] text-violet-700">{eyebrow}</p> : null}
        <h1 className="mt-2 text-3xl font-black tracking-[-.055em] text-[#111326] sm:text-4xl">{title}</h1>
        {description ? <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
