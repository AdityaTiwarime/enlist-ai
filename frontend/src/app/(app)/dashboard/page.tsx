"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Activity, Briefcase, Plus, UserCheck, UserPlus, Users } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCanEdit, useMe } from "@/lib/queries";
import type { DashboardSummary } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

function Stat({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Users }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{label}</p>
        <Icon className="size-4 text-slate-400" aria-hidden />
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
    </Card>
  );
}

export default function DashboardPage() {
  const me = useMe();
  const canEdit = useCanEdit();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<DashboardSummary>("/dashboard/summary"),
  });

  const firstName = me.data?.user.full_name.split(" ")[0];
  const maxStage = Math.max(1, ...(data?.pipeline.map((s) => s.count) ?? [1]));

  return (
    <>
      <PageHeader
        title={firstName ? `Good to see you, ${firstName}` : "Dashboard"}
        description="Where hiring stands across your workspace."
        actions={
          canEdit && (
            <>
              <Link href="/jobs/new">
                <Button variant="secondary">
                  <Briefcase className="size-4" /> New job
                </Button>
              </Link>
              <Link href="/candidates/new">
                <Button>
                  <Plus className="size-4" /> Add candidate
                </Button>
              </Link>
            </>
          )
        }
      />
      <ErrorNote message={error?.message} />
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Open jobs" value={data.open_jobs} icon={Briefcase} />
            <Stat label="Active candidates" value={data.active_candidates} icon={Users} />
            <Stat label="Added this week" value={data.candidates_added_7d} icon={UserPlus} />
            <Stat label="Hired" value={data.hired} icon={UserCheck} />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader
                title="Pipeline"
                description="Active candidates in each stage"
                action={
                  <Link href="/pipeline" className="text-sm font-medium text-brand-600 hover:underline">
                    Open board
                  </Link>
                }
              />
              <ul className="space-y-3 px-5 py-5">
                {data.pipeline.map((s) => (
                  <li key={s.stage_id} className="grid grid-cols-[8rem_1fr_2rem] items-center gap-3 text-sm">
                    <span className="truncate text-slate-600">{s.name}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className="block h-full rounded-full bg-gradient-to-r from-brand-500 to-signal-500"
                        style={{ width: `${(s.count / maxStage) * 100}%` }}
                      />
                    </span>
                    <span className="text-right font-medium tabular-nums text-slate-900">{s.count}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Recent activity" description="Latest stage moves" />
              {data.recent_activity.length === 0 ? (
                <EmptyState
                  icon={<Activity className="size-5" />}
                  title="Nothing yet"
                  description="When candidates are added or moved, it shows up here."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recent_activity.map((a, i) => (
                    <li key={`${a.candidate_id}-${i}`} className="px-5 py-3 text-sm">
                      <Link href={`/candidates/${a.candidate_id}`} className="font-medium text-slate-900 hover:underline">
                        {a.candidate_name}
                      </Link>{" "}
                      <span className="text-slate-500">moved to</span>{" "}
                      <span className="font-medium text-slate-700">{a.to_stage}</span>
                      <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(a.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
