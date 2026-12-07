import { cn } from "@/lib/utils";

export function Logo({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <defs>
          <linearGradient id="enlist-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#608bfa" />
            <stop offset="1" stopColor="#14b8a6" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#enlist-g)" />
        <path d="M10 9h12v3H13.5v2.5H21v3h-7.5V20H22v3H10z" fill="#fff" />
      </svg>
      <span
        className={cn(
          "text-[15px] font-semibold tracking-tight",
          dark ? "text-white" : "text-slate-900",
        )}
      >
        Enlist <span className="text-brand-400">AI</span>
      </span>
    </span>
  );
}
