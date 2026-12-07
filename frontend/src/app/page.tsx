import Link from "next/link";
import { ArrowRight, Briefcase, KanbanSquare, ShieldCheck, Users } from "lucide-react";
import { Logo } from "@/components/app/logo";

const features = [
  {
    icon: Briefcase,
    title: "Structured job positions",
    text: "Required and preferred skills, experience range and interview rounds on every role.",
  },
  {
    icon: Users,
    title: "Candidates with real context",
    text: "Upload a PDF or DOCX resume, get skill suggestions to confirm, keep notes in one place.",
  },
  {
    icon: KanbanSquare,
    title: "A pipeline your team shares",
    text: "Move people through stages with a full history of who moved them and why.",
  },
  {
    icon: ShieldCheck,
    title: "Integrity, designed in",
    text: "Roles, tenant isolation and an audit log from day one. Live interview integrity comes next.",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-ink-950 text-white">
      <div className="grid-glow">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Logo dark />
          <nav className="flex items-center gap-2 text-sm">
            <Link href="/login" className="rounded-lg px-3 py-2 text-slate-300 hover:text-white">
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-white px-4 py-2 font-medium text-ink-950 hover:bg-slate-100"
            >
              Create workspace
            </Link>
          </nav>
        </header>

        <section className="mx-auto max-w-6xl px-6 pb-24 pt-20 text-center sm:pt-28">
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
            <span className="size-1.5 rounded-full bg-signal-400" /> Phase 1 · Hiring workspace
          </p>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
            Hire on evidence,{" "}
            <span className="bg-gradient-to-r from-brand-300 to-signal-400 bg-clip-text text-transparent">
              not on guesswork.
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-slate-400 sm:text-lg">
            Enlist AI keeps your roles, candidates and pipeline in one secure workspace, built to
            carry fair, verifiable interviews.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-3 text-sm font-medium hover:bg-brand-500"
            >
              Start free <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-white/15 px-5 py-3 text-sm font-medium text-slate-200 hover:bg-white/5"
            >
              I already have an account
            </Link>
          </div>
        </section>
      </div>

      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-4">
        {features.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <Icon className="size-5 text-brand-300" aria-hidden />
            <h2 className="mt-4 text-sm font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{text}</p>
          </div>
        ))}
      </section>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} Enlist AI
      </footer>
    </div>
  );
}
