"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { Avatar, Spinner } from "@/components/ui";
import { api, ApiError, refreshAccessToken } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useMe } from "@/lib/queries";
import { cn, ROLE_LABELS } from "@/lib/utils";
import { Logo } from "./logo";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/candidates", label: "Candidates", icon: Users },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
];
const adminNav = [
  { href: "/team", label: "Team", icon: UsersRound },
  { href: "/audit", label: "Audit log", icon: ScrollText },
  { href: "/settings", label: "Settings", icon: Settings },
];

function useSession() {
  const token = useAuthStore((s) => s.accessToken);
  const [checked, setChecked] = useState(Boolean(token));
  useEffect(() => {
    if (token) return setChecked(true);
    let cancelled = false;
    refreshAccessToken().then(() => !cancelled && setChecked(true));
    return () => {
      cancelled = true;
    };
  }, [token]);
  return { token, checked };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const { token, checked } = useSession();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const leaving = useRef(false); // signing out on purpose: go to /login without ?next=

  const signedOut =
    (checked && !token) || (me.error instanceof ApiError && me.error.status === 401);

  useEffect(() => {
    if (signedOut && !leaving.current) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, router, pathname]);

  useEffect(() => setOpen(false), [pathname]);

  if (!token || !me.data) return <div className="min-h-screen"><Spinner label="Opening your workspace" /></div>;

  const { user, organization } = me.data;
  const isAdmin = user.role === "org_admin";

  const signOut = async () => {
    leaving.current = true;
    try {
      await api("/auth/logout", { method: "POST", auth: false });
    } finally {
      useAuthStore.getState().setAccessToken(null);
      qc.clear();
      router.replace("/login");
    }
  };

  const link = ({ href, label, icon: Icon }: (typeof nav)[number]) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          active
            ? "bg-white/10 font-medium text-white"
            : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
        )}
      >
        <Icon className="size-4" aria-hidden />
        {label}
      </Link>
    );
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-ink-900 px-3 py-5">
      <div className="px-2">
        <Logo dark />
      </div>
      <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">Workspace</p>
        <p className="truncate text-sm font-medium text-white" data-testid="org-name">
          {organization.name}
        </p>
      </div>
      <nav className="mt-6 space-y-1" aria-label="Main">
        {nav.map(link)}
      </nav>
      {isAdmin && (
        <>
          <p className="mt-6 px-3 text-[11px] uppercase tracking-wider text-slate-500">Admin</p>
          <nav className="mt-2 space-y-1" aria-label="Admin">
            {adminNav.map(link)}
          </nav>
        </>
      )}
      <div className="mt-auto flex items-center gap-3 rounded-lg px-2 py-2">
        <Avatar name={user.full_name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{user.full_name}</p>
          <p className="truncate text-xs text-slate-500">{ROLE_LABELS[user.role]}</p>
        </div>
        <button
          onClick={signOut}
          className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-60 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
          <button
            className="absolute left-64 top-3 ml-2 rounded-md bg-white p-1.5"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/80 px-4 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-md p-1.5 hover:bg-slate-100">
            <Menu className="size-5" />
          </button>
          <Logo />
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
