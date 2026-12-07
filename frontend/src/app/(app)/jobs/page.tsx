"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, MapPin, Plus, Search, Users } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Input,
  PageHeader,
  Select,
  Spinner,
  statusTone,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useCanEdit } from "@/lib/queries";
import type { Job, Page } from "@/lib/types";
import { EMPLOYMENT_LABELS, formatDate } from "@/lib/utils";
import { useDebounced } from "@/lib/use-debounced";

export default function JobsPage() {
  const canEdit = useCanEdit();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const search = useDebounced(q);
  const { data, isLoading, error } = useQuery({
    queryKey: ["jobs", { search, status }],
    queryFn: () => api<Page<Job>>("/jobs", { query: { q: search, status } }),
  });

  return (
    <>
      <PageHeader
        title="Jobs"
        description="Every open, draft and closed position."
        actions={
          canEdit && (
            <Link href="/jobs/new">
              <Button>
                <Plus className="size-4" /> New job
              </Button>
            </Link>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search jobs" placeholder="Search by title or location" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="draft">Draft</option>
          <option value="closed">Closed</option>
        </Select>
      </div>
      <ErrorNote message={error?.message} />
      {isLoading ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Card>
          <EmptyState
            icon={<Briefcase className="size-5" />}
            title={search || status ? "No jobs match" : "No jobs yet"}
            description={search || status ? "Try a different search or filter." : "Create your first position to start adding candidates to it."}
            action={canEdit && !search && !status && (
              <Link href="/jobs/new"><Button><Plus className="size-4" /> New job</Button></Link>
            )}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map((job) => (
            <Link key={job.id} href={`/jobs/${job.id}`} className="group">
              <Card className="h-full p-5 transition group-hover:border-brand-200 group-hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold text-slate-900 group-hover:text-brand-700">{job.title}</h2>
                  <Badge tone={statusTone(job.status)} className="capitalize">{job.status}</Badge>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                  <span>{EMPLOYMENT_LABELS[job.employment_type]}</span>
                  {job.location && (
                    <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{job.location}</span>
                  )}
                  <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{job.candidate_count} candidates</span>
                </p>
                {job.required_skills.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {job.required_skills.slice(0, 6).map((s) => <Badge key={s}>{s}</Badge>)}
                    {job.required_skills.length > 6 && <Badge>+{job.required_skills.length - 6}</Badge>}
                  </div>
                )}
                <p className="mt-4 text-xs text-slate-400">Created {formatDate(job.created_at)}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
