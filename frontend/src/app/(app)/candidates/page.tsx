"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus, Search, Users } from "lucide-react";
import {
  Avatar,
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
import { useCanEdit, useJobOptions, useStages } from "@/lib/queries";
import type { CandidateSummary, Page } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { useDebounced } from "@/lib/use-debounced";

const PAGE = 25;

export default function CandidatesPage() {
  const canEdit = useCanEdit();
  const jobs = useJobOptions();
  const stages = useStages();
  const [q, setQ] = useState("");
  const [skill, setSkill] = useState("");
  const [jobId, setJobId] = useState("");
  const [stageId, setStageId] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [offset, setOffset] = useState(0);
  const search = useDebounced(q);
  const skillSearch = useDebounced(skill);
  const filters = { q: search, skill: skillSearch, job_id: jobId, stage_id: stageId, status, sort };

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ["candidates", filters, offset],
    queryFn: () => api<Page<CandidateSummary>>("/candidates", { query: { ...filters, limit: PAGE, offset } }),
    placeholderData: keepPreviousData,
  });

  const filtered = Boolean(search || skillSearch || jobId || stageId || status);
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setOffset(0);
  };

  return (
    <>
      <PageHeader
        title="Candidates"
        description={data ? `${data.total} ${data.total === 1 ? "person" : "people"}` : undefined}
        actions={canEdit && (
          <Link href="/candidates/new"><Button><Plus className="size-4" /> Add candidate</Button></Link>
        )}
      />
      <Card className="mb-4 p-3">
        <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1fr]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input aria-label="Search candidates" placeholder="Name or email" value={q} onChange={(e) => reset(setQ)(e.target.value)} className="pl-9" />
          </div>
          <Input aria-label="Filter by skill" placeholder="Skill" value={skill} onChange={(e) => reset(setSkill)(e.target.value)} />
          <Select aria-label="Filter by job" value={jobId} onChange={(e) => reset(setJobId)(e.target.value)}>
            <option value="">All jobs</option>
            {jobs.data?.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </Select>
          <Select aria-label="Filter by stage" value={stageId} onChange={(e) => reset(setStageId)(e.target.value)}>
            <option value="">All stages</option>
            {stages.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select aria-label="Filter by status" value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="hired">Hired</option>
            <option value="rejected">Rejected</option>
            <option value="withdrawn">Withdrawn</option>
          </Select>
          <Select aria-label="Sort" value={sort} onChange={(e) => reset(setSort)(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
            <option value="name">Name A–Z</option>
          </Select>
        </div>
      </Card>
      <ErrorNote message={error?.message} />
      {isLoading ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Card>
          <EmptyState
            icon={<Users className="size-5" />}
            title={filtered ? "No candidates match" : "No candidates yet"}
            description={filtered ? "Try removing a filter." : "Add someone and upload their resume to get started."}
            action={canEdit && !filtered && (
              <Link href="/candidates/new"><Button><Plus className="size-4" /> Add candidate</Button></Link>
            )}
          />
        </Card>
      ) : (
        <Card className={isFetching ? "opacity-70 transition-opacity" : undefined}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Candidate</th>
                  <th className="px-5 py-3 font-medium">Job</th>
                  <th className="px-5 py-3 font-medium">Stage</th>
                  <th className="px-5 py-3 font-medium">Skills</th>
                  <th className="px-5 py-3 font-medium">Added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <Link href={`/candidates/${c.id}`} className="flex items-center gap-3">
                        <Avatar name={c.full_name} />
                        <span>
                          <span className="block font-medium text-slate-900 hover:underline">{c.full_name}</span>
                          <span className="block text-xs text-slate-500">{c.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{c.job_title ?? <span className="text-slate-400">—</span>}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge tone="brand">{c.stage_name}</Badge>
                        {c.status !== "active" && <Badge tone={statusTone(c.status)} className="capitalize">{c.status}</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex max-w-64 flex-wrap gap-1">
                        {c.skills.slice(0, 4).map((s) => <Badge key={s}>{s}</Badge>)}
                        {c.skills.length > 4 && <Badge>+{c.skills.length - 4}</Badge>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">{formatDate(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > PAGE && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
              <span>{offset + 1}–{Math.min(offset + PAGE, data.total)} of {data.total}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
                <Button size="sm" variant="secondary" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)} aria-label="Next page"><ChevronRight className="size-4" /></Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
