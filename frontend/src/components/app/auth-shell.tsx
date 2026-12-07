import Link from "next/link";
import { Logo } from "./logo";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="grid-glow relative hidden flex-col justify-between bg-ink-950 p-10 text-white lg:flex">
        <Link href="/">
          <Logo dark />
        </Link>
        <div>
          <p className="text-3xl font-semibold leading-tight tracking-tight">
            One workspace for every role,
            <br />
            every candidate, every decision.
          </p>
          <p className="mt-4 max-w-md text-sm text-slate-400">
            Your organization&apos;s data is isolated, every change is audited, and access follows
            each person&apos;s role.
          </p>
        </div>
        <p className="text-xs text-slate-500">Enlist AI</p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block lg:hidden">
            <Logo />
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-sm text-slate-500">{footer}</p>
        </div>
      </main>
    </div>
  );
}
