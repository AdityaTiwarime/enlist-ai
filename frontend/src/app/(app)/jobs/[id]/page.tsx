"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft, Pencil, Users } from "lucide-react";
import { Badge, Button, Card, CardHeader, ErrorNote, PageHeader, Spinner, statusTone } from "@/components/ui";
import { JobForm } from "@/components/app/job-form";
import { api } from "@/lib/api";
import { useCanEdit } from "@/lib/queries";
import type { CandidateSummary, Job, Page } from "@/lib/types";
import { EMPLOYMENT_LABELS, formatDate } from "@/lib/utils";

function experience(job: Job) {
  const { min_experience_years: lo, max_experience_years: hi } = job;
  if (lo === null && hi === null) return "Any";
  if (lo !== null && hi !== null) return `${lo}–${hi} years`;
  return lo !== null ? `${lo}+ years` : `Up to ${hi} years`;
}

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const [editing, setEditing] = useState(false);

  const job = useQuery({ queryKey: ["jobs", id], queryFn: () => api<Job>(`/jobs/${id}`) });
  const candidates = useQuery({
    queryKey: ["candidates", { job: id }],
    queryFn: () => api<Page<CandidateSummary>>("/candidates", { query: { job_id: id, limit: 50 } }),
  });
  const archive = useMutation({
    mutationFn: () => api(`/jobs/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["jobs"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      router.push("/jobs");
    },
  });

  if (job.isLoading) return <Spinner />;
  if (job.error || !job.data) return <ErrorNote message={job.error?.message ?? "Job not found"} />;
  const j = job.data;

  if (editing) {
    return (
      <>
        <PageHeader title={`Edit · ${j.title}`} />
        <Card className="p-6">
          <JobForm
            initial={j}
            submitLabel="Save changes"
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              const updated = await api<Job>(`/jobs/${id}`, { method: "PATCH", body: values });
              qc.setQueryData(["jobs", id], { ...updated, candidate_count: j.candidate_count });
              qc.invalidateQueries({ queryKey: ["jobs"] });
              setEditing(false);
            }}
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <Link href="/jobs" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All jobs
      </Link>
      <PageHeader
        title={j.title}
        description={[EMPLOYMENT_LABELS[j.employment_type], j.location, `Created ${formatDate(j.created_at)}`].filter(Boolean).join(" · ")}
        actions={
          canEdit && (
            <>
              <Button
                variant="danger"
                loading={archive.isPending}
                onClick={() => {
                  if (confirm("Archive this job? Its candidates stay, but the job is removed from lists.")) archive.mutate();
                }}
              >
                <Archive className="size-4" /> Archive
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Edit
              </Button>
            </>
          )
        }
      />
      <ErrorNote message={archive.error?.message} />
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="About the role" />
            <div className="whitespace-pre-wrap px-5 py-4 text-sm leading-relaxed text-slate-700">
              {j.description || <span className="text-slate-400">No description yet.</span>}
            </div>
          </Card>
          <Card>
            <CardHeader
              title="Candidates"
              description={`${j.candidate_count} linked to this job`}
              action={canEdit && (
                <Link href={`/candidates/new?job=${j.id}`} className="text-sm font-medium text-brand-600 hover:underline">Add candidate</Link>
              )}
            />
            {candidates.data?.items.length ? (
              <ul className="divide-y divide-slate-100">
                {candidates.data.items.map((c) => (
                  <li key={c.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <Link href={`/candidates/${c.id}`} className="font-medium text-slate-900 hover:underline">{c.full_name}</Link>
                    <Badge tone="brand">{c.stage_name}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-slate-500"><Users className="size-4" /> No candidates yet.</p>
            )}
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="Details" />
          <dl className="space-y-4 px-5 py-4 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd><Badge tone={statusTone(j.status)} className="capitalize">{j.status}</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Experience</dt><dd className="font-medium text-slate-800">{experience(j)}</dd></div>
            <div>
              <dt className="mb-2 text-slate-500">Required skills</dt>
              <dd className="flex flex-wrap gap-1.5">{j.required_skills.length ? j.required_skills.map((s) => <Badge key={s} tone="brand">{s}</Badge>) : <span className="text-slate-400">None</span>}</dd>
            </div>
            <div>
              <dt className="mb-2 text-slate-500">Preferred skills</dt>
              <dd className="flex flex-wrap gap-1.5">{j.preferred_skills.length ? j.preferred_skills.map((s) => <Badge key={s}>{s}</Badge>) : <span className="text-slate-400">None</span>}</dd>
            </div>
            <div>
              <dt className="mb-2 text-slate-500">Interview rounds</dt>
              <dd>
                <ol className="space-y-1.5">
                  {j.interview_rounds.map((r, i) => (
                    <li key={r} className="flex items-center gap-2 text-slate-700">
                      <span className="grid size-5 place-items-center rounded-full bg-slate-100 text-[11px] font-semibold">{i + 1}</span>{r}
                    </li>
                  ))}
                </ol>
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </>
  );
}
