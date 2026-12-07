import { useEffect, useState, type PropsWithChildren, type ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import clsx from "clsx";

export type SectionShellProps = PropsWithChildren<{
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  theme?: "light" | "dark";
  className?: string;
  compact?: boolean;
}>;

export function SectionShell({
  eyebrow,
  title,
  description,
  action,
  theme = "light",
  children,
  className,
  compact = false
}: SectionShellProps) {
  const isDark = theme === "dark";

  return (
    <section className={clsx("relative overflow-hidden", compact ? "py-10 md:py-14" : "py-12 md:py-16", className)}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <Reveal className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            {eyebrow && (
              <p
                className={clsx(
                  "mb-2 text-xs font-extrabold uppercase tracking-[0.18em]",
                  isDark ? "text-emerald-400" : "text-emerald-700"
                )}
              >
                {eyebrow}
              </p>
            )}
            <h2
              className={clsx(
                "text-2xl font-extrabold tracking-tight sm:text-3xl md:text-[34px] md:leading-[1.18]",
                isDark ? "text-white" : "text-ink"
              )}
            >
              {title}
            </h2>
            {description && (
              <p
                className={clsx(
                  "mt-2.5 text-sm leading-relaxed sm:text-[15px]",
                  isDark ? "text-slate-300" : "text-slate-600"
                )}
              >
                {description}
              </p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </Reveal>
        {children}
      </div>
    </section>
  );
}

export function Reveal({ children, className, delay = 0 }: PropsWithChildren<{ className?: string; delay?: number }>) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-48px" }}
      transition={{ duration: 0.35, delay: Math.min(delay, 0.2), ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function CountUp({ value, suffix = "+" }: { value: number; suffix?: string }) {
  const raw = useMotionValue(0);
  const spring = useSpring(raw, { stiffness: 80, damping: 18 });
  const display = useTransform(spring, (latest) => `${Math.round(latest).toLocaleString("vi-VN")}${suffix}`);
  const [text, setText] = useState("0");

  useEffect(() => {
    const unsubscribe = display.on("change", setText);
    raw.set(value);
    return unsubscribe;
  }, [display, raw, value]);

  return <span>{text}</span>;
}

/** Zero-CLS skeleton matching the exact proportions of CourtCard. */
export function SkeletonCard() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="aspect-[4/3] w-full animate-pulse bg-slate-200/80" />
      <div className="flex flex-1 flex-col p-4">
        <div className="h-5 w-4/5 animate-pulse rounded-md bg-slate-200/90" />
        <div className="mt-2.5 h-3.5 w-3/5 animate-pulse rounded-md bg-slate-100" />
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between border-t border-slate-100 pt-3.5">
            <div className="h-5 w-28 animate-pulse rounded-md bg-slate-200/80" />
            <div className="h-4 w-16 animate-pulse rounded-md bg-slate-100" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Pill({ children, tone = "dark" }: PropsWithChildren<{ tone?: "dark" | "green" | "blue" | "amber" }>) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide",
        tone === "dark" && "bg-slate-950/75 text-white backdrop-blur-md",
        tone === "green" && "bg-emerald-50 text-emerald-700",
        tone === "blue" && "bg-sky-50 text-sky-700",
        tone === "amber" && "bg-amber-50 text-amber-800"
      )}
    >
      {children}
    </span>
  );
}
