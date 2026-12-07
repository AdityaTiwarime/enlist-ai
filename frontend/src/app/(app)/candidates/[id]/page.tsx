"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  Check,
  Download,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  ErrorNote,
  Input,
  Select,
  Spinner,
  statusTone,
  Textarea,
} from "@/components/ui";
import { CandidateForm } from "@/components/app/candidate-form";
import { api, downloadFile } from "@/lib/api";
import { useCanEdit, useStages } from "@/lib/queries";
import type { CandidateDetail, CandidateSummary, Skill } from "@/lib/types";
import { formatDate, formatDateTime } from "@/lib/utils";

const MAX_RESUME = 5 * 1024 * 1024;

function useCandidate(id: string) {
  return useQuery({
    queryKey: ["candidate", id],
    queryFn: () => api<CandidateDetail>(`/candidates/${id}`),
  });
}

function useRefresh(id: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["candidate", id] });
    qc.invalidateQueries({ queryKey: ["candidates"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["stages"] });
  };
}

function ResumeCard({ c, canEdit }: { c: CandidateDetail; canEdit: boolean }) {
  const qc = useQueryClient();
  const refresh = useRefresh(c.id);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api<CandidateDetail>(`/candidates/${c.id}/resume`, { form });
    },
    onSuccess: (detail) => {
      qc.setQueryData(["candidate", c.id], detail);
      refresh();
    },
    onError: (e) => setError(e.message),
  });

  const pick = (file?: File) => {
    setError(null);
    if (!file) return;
    if (file.size > MAX_RESUME) return setError("That file is over 5 MB.");
    if (!/\.(pdf|docx)$/i.test(file.name)) return setError("Upload a PDF or DOCX file.");
    upload.mutate(file);
  };

  return (
    <Card>
      <CardHeader
        title="Resume"
        description="PDF or DOCX, up to 5 MB"
        action={canEdit && (
          <>
            <input ref={input} type="file" accept=".pdf,.docx" className="hidden" data-testid="resume-input" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
            <Button size="sm" variant="secondary" loading={upload.isPending} onClick={() => input.current?.click()}>
              <Upload className="size-4" /> {c.resume ? "Replace" : "Upload"}
            </Button>
          </>
        )}
      />
      <div className="space-y-3 px-5 py-4">
        <ErrorNote message={error} />
        {c.resume ? (
          <>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileText className="size-5 shrink-0 text-brand-600" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{c.resume.filename}</p>
                  <p className="text-xs text-slate-500">
                    {(c.resume.size_bytes / 1024).toFixed(0)} KB · {formatDate(c.resume.created_at)}
                    {c.resume.parse_status === "failed" && " · text couldn't be read"}
                  </p>
                </div>
              </div>
              <Button size="sm" variant="ghost" aria-label="Download resume" onClick={() => downloadFile(`/candidates/${c.id}/resume`, c.resume!.filename).catch((e) => setError(e.message))}>
                <Download className="size-4" />
              </Button>
            </div>
            {c.resume_text_preview && (
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-500 hover:text-slate-800">Extracted text</summary>
                <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{c.resume_text_preview}</p>
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">No resume yet.</p>
        )}
      </div>
    </Card>
  );
}

function SkillsCard({ c, canEdit }: { c: CandidateDetail; canEdit: boolean }) {
  const qc = useQueryClient();
  const refresh = useRefresh(c.id);
  const [draft, setDraft] = useState("");
  const save = useMutation({
    mutationFn: (skills: Skill[]) =>
      api<Skill[]>(`/candidates/${c.id}/skills`, {
        method: "PUT",
        body: { skills: skills.map(({ name, verified }) => ({ name, verified })) },
      }),
    onSuccess: (skills) => {
      qc.setQueryData<CandidateDetail>(["candidate", c.id], (old) => old && { ...old, skill_details: skills, skills: skills.map((s) => s.name) });
      refresh();
    },
  });
  const skills = c.skill_details;
  const suggested = skills.filter((s) => !s.verified);
  const confirmed = skills.filter((s) => s.verified);

  const setVerified = (name: string, verified: boolean) =>
    save.mutate(skills.map((s) => (s.name === name ? { ...s, verified } : s)));
  const remove = (name: string) => save.mutate(skills.filter((s) => s.name !== name));
  const add = () => {
    const name = draft.trim();
    if (!name || skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) return setDraft("");
    save.mutate([...skills, { name, source: "manual", verified: true }]);
    setDraft("");
  };

  return (
    <Card>
      <CardHeader title="Skills" description="Suggestions from the resume stay unconfirmed until someone checks them." />
      <div className="space-y-4 px-5 py-4">
        <ErrorNote message={save.error?.message} />
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Confirmed</p>
          <div className="flex flex-wrap gap-1.5" data-testid="confirmed-skills">
            {confirmed.length ? confirmed.map((s) => (
              <Badge key={s.name} tone="green">
                {s.name}
                {canEdit && <button onClick={() => remove(s.name)} aria-label={`Remove ${s.name}`} className="opacity-60 hover:opacity-100"><X className="size-3" /></button>}
              </Badge>
            )) : <span className="text-sm text-slate-400">None yet</span>}
          </div>
        </div>
        {suggested.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-slate-500"><Sparkles className="size-3.5" /> Suggested from resume</p>
            <div className="flex flex-wrap gap-1.5" data-testid="suggested-skills">
              {suggested.map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-700">
                  {s.name}
                  {canEdit && (
                    <>
                      <button onClick={() => setVerified(s.name, true)} aria-label={`Confirm ${s.name}`} className="text-emerald-600 hover:text-emerald-800"><Check className="size-3.5" /></button>
                      <button onClick={() => remove(s.name)} aria-label={`Dismiss ${s.name}`} className="text-slate-400 hover:text-red-600"><X className="size-3.5" /></button>
                    </>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}
        {canEdit && (
          <form method="post" onSubmit={(e) => { e.preventDefault(); add(); }} className="flex gap-2">
            <Input aria-label="Add a skill" placeholder="Add a skill" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} />
            <Button type="submit" variant="secondary" loading={save.isPending}>Add</Button>
          </form>
        )}
      </div>
    </Card>
  );
}

function NotesCard({ c }: { c: CandidateDetail }) {
  const refresh = useRefresh(c.id);
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: () => api(`/candidates/${c.id}/notes`, { body: { body } }),
    onSuccess: () => {
      setBody("");
      refresh();
    },
  });
  return (
    <Card>
      <CardHeader title="Notes" description="Visible to everyone in your workspace." />
      <div className="space-y-4 px-5 py-4">
        <form method="post" onSubmit={(e) => { e.preventDefault(); if (body.trim()) add.mutate(); }} className="space-y-2">
          <Textarea aria-label="New note" placeholder="Share feedback or context…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} rows={3} />
          <ErrorNote message={add.error?.message} />
          <div className="flex justify-end">
            <Button size="sm" type="submit" loading={add.isPending} disabled={!body.trim()}>Add note</Button>
          </div>
        </form>
        <ul className="space-y-3">
          {c.notes.map((n) => (
            <li key={n.id} className="rounded-lg bg-slate-50 p-3">
              <p className="whitespace-pre-wrap text-sm text-slate-800">{n.body}</p>
              <p className="mt-1.5 text-xs text-slate-500">{n.author_email ?? "Removed user"} · {formatDateTime(n.created_at)}</p>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function StageCard({ c, canEdit }: { c: CandidateDetail; canEdit: boolean }) {
  const stages = useStages();
  const refresh = useRefresh(c.id);
  const [stageId, setStageId] = useState(c.stage_id);
  const [note, setNote] = useState("");
  const move = useMutation({
    mutationFn: () => api<CandidateSummary>(`/candidates/${c.id}/stage`, { body: { stage_id: stageId, note: note.trim() || null } }),
    onSuccess: () => {
      setNote("");
      refresh();
    },
  });
  return (
    <Card>
      <CardHeader title="Stage" />
      <div className="space-y-4 px-5 py-4">
        {canEdit && (
          <form method="post" onSubmit={(e) => { e.preventDefault(); move.mutate(); }} className="space-y-2">
            <Select aria-label="Move to stage" value={stageId} onChange={(e) => setStageId(e.target.value)}>
              {stages.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input aria-label="Reason (optional)" placeholder="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            <ErrorNote message={move.error?.message} />
            <Button type="submit" size="sm" className="w-full" disabled={stageId === c.stage_id} loading={move.isPending}>Move candidate</Button>
          </form>
        )}
        <ol className="relative space-y-4 border-l border-slate-200 pl-4" aria-label="Stage history">
          {c.history.map((h, i) => (
            <li key={i} className="text-sm">
              <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full border-2 border-white bg-brand-500" />
              <p className="text-slate-800">
                {h.from_stage ? <>{h.from_stage} → <span className="font-medium">{h.to_stage}</span></> : <>Added to <span className="font-medium">{h.to_stage}</span></>}
              </p>
              {h.note && <p className="text-slate-600">&ldquo;{h.note}&rdquo;</p>}
              <p className="text-xs text-slate-500">{h.moved_by_email ?? "System"} · {formatDateTime(h.created_at)}</p>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

export default function CandidatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const refresh = useRefresh(id);
  const { data: c, isLoading, error } = useCandidate(id);
  const [editing, setEditing] = useState(false);
  const archive = useMutation({
    mutationFn: () => api(`/candidates/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["jobs"] });
      router.push("/candidates");
    },
  });

  if (isLoading) return <Spinner />;
  if (error || !c) return <ErrorNote message={error?.message ?? "Candidate not found"} />;

  return (
    <>
      <Link href="/candidates" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All candidates
      </Link>
      <Card className="mb-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={c.full_name} className="size-14 text-lg" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{c.full_name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge tone="brand">{c.stage_name}</Badge>
                <Badge tone={statusTone(c.status)} className="capitalize">{c.status}</Badge>
                {c.job_id && <Link href={`/jobs/${c.job_id}`} className="text-sm text-slate-600 hover:underline">{c.job_title}</Link>}
              </div>
            </div>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <Button variant="danger" loading={archive.isPending} onClick={() => confirm(`Archive ${c.full_name}? They will be hidden from lists.`) && archive.mutate()}>
                <Archive className="size-4" /> Archive
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="size-4" /> Edit</Button>
            </div>
          )}
        </div>
        <ErrorNote message={archive.error?.message} />
        <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-5 text-sm sm:grid-cols-4">
          <div className="flex items-center gap-2 text-slate-600"><Mail className="size-4 text-slate-400" /><dd className="truncate">{c.email}</dd></div>
          <div className="flex items-center gap-2 text-slate-600"><Phone className="size-4 text-slate-400" /><dd>{c.phone ?? "—"}</dd></div>
          <div className="flex items-center gap-2 text-slate-600"><MapPin className="size-4 text-slate-400" /><dd>{c.location ?? "—"}</dd></div>
          <div className="text-slate-600"><dt className="sr-only">Experience</dt><dd>{c.years_experience !== null ? `${c.years_experience} yrs experience` : "Experience —"}{c.source ? ` · via ${c.source}` : ""}</dd></div>
        </dl>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <ResumeCard c={c} canEdit={canEdit} />
          <SkillsCard c={c} canEdit={canEdit} />
          <NotesCard c={c} />
        </div>
        <div className="space-y-6">
          <StageCard key={c.stage_id} c={c} canEdit={canEdit} />
          {canEdit && (
            <Card className="p-5">
              <label htmlFor="status-select" className="mb-2 block text-sm font-semibold text-slate-900">Status</label>
              <StatusSelect c={c} />
            </Card>
          )}
        </div>
      </div>
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit candidate">
        <CandidateForm
          initial={c}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (values) => {
            await api(`/candidates/${id}`, { method: "PATCH", body: values });
            refresh();
            qc.invalidateQueries({ queryKey: ["jobs"] });
            setEditing(false);
          }}
        />
      </Dialog>
    </>
  );
}

function StatusSelect({ c }: { c: CandidateDetail }) {
  const refresh = useRefresh(c.id);
  const update = useMutation({
    mutationFn: (status: string) => api(`/candidates/${c.id}`, { method: "PATCH", body: { status } }),
    onSuccess: refresh,
  });
  return (
    <>
      <Select id="status-select" value={c.status} disabled={update.isPending} onChange={(e) => update.mutate(e.target.value)}>
        <option value="active">Active</option>
        <option value="hired">Hired</option>
        <option value="rejected">Rejected</option>
        <option value="withdrawn">Withdrawn</option>
      </Select>
      <ErrorNote message={update.error?.message} />
    </>
  );
}
