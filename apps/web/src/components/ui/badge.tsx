import { cn } from "@/lib/utils";

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "pass" | "fail" | "warn" | "muted";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        variant === "default" && "bg-slate-700 text-slate-200",
        variant === "pass" && "bg-emerald-900/60 text-emerald-300 border border-emerald-700/50",
        variant === "fail" && "bg-rose-900/60 text-rose-300 border border-rose-700/50",
        variant === "warn" && "bg-amber-900/60 text-amber-300 border border-amber-700/50",
        variant === "muted" && "bg-slate-800 text-slate-400",
        className
      )}
      {...props}
    />
  );
}
