"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, ErrorNote, PageHeader, Select, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useCanEdit, useJobOptions, useStages } from "@/lib/queries";
import type { CandidateSummary, Page } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function PipelinePage() {
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const stages = useStages();
  const jobs = useJobOptions();
  const [jobId, setJobId] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const key = ["candidates", "board", jobId];

  const board = useQuery({
    queryKey: key,
    queryFn: () =>
      api<Page<CandidateSummary>>("/candidates", { query: { status: "active", job_id: jobId, limit: 100, sort: "updated" } }),
  });

  const move = useMutation({
    mutationFn: ({ id, stageId }: { id: string; stageId: string }) =>
      api(`/candidates/${id}/stage`, { body: { stage_id: stageId } }),
    // Move the card right away; put it back if the API says no.
    onMutate: async ({ id, stageId }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Page<CandidateSummary>>(key);
      const name = stages.data?.find((s) => s.id === stageId)?.name ?? "";
      qc.setQueryData<Page<CandidateSummary>>(key, (old) =>
        old && { ...old, items: old.items.map((c) => (c.id === id ? { ...c, stage_id: stageId, stage_name: name } : c)) },
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(key, ctx.previous),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["candidates"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["stages"] });
    },
  });

  const drop = (stageId: string) => {
    const card = board.data?.items.find((c) => c.id === dragId);
    if (card && card.stage_id !== stageId) move.mutate({ id: card.id, stageId });
    setDragId(null);
    setOverStage(null);
  };

  return (
    <>
      <PageHeader
        title="Pipeline"
        description={canEdit ? "Drag a card to move someone to another stage." : "Active candidates by stage."}
        actions={
          <Select aria-label="Filter by job" value={jobId} onChange={(e) => setJobId(e.target.value)} className="w-56">
            <option value="">All jobs</option>
            {jobs.data?.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </Select>
        }
      />
      <ErrorNote message={board.error?.message ?? move.error?.message} />
      {board.isLoading || stages.isLoading ? (
        <Spinner />
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
          <div className="flex min-w-max gap-4">
            {stages.data?.map((stage) => {
              const cards = board.data?.items.filter((c) => c.stage_id === stage.id) ?? [];
              return (
                <section
                  key={stage.id}
                  aria-label={stage.name}
                  onDragOver={(e) => { if (canEdit && dragId) { e.preventDefault(); setOverStage(stage.id); } }}
                  onDragLeave={() => setOverStage((s) => (s === stage.id ? null : s))}
                  onDrop={() => drop(stage.id)}
                  className={cn(
                    "flex w-64 flex-col rounded-xl border bg-slate-100/70 p-2 transition-colors",
                    overStage === stage.id ? "border-brand-400 bg-brand-50" : "border-transparent",
                  )}
                >
                  <header className="flex items-center justify-between px-2 py-2">
                    <h2 className="text-sm font-semibold text-slate-700">{stage.name}</h2>
                    <span className="rounded-full bg-white px-2 text-xs font-medium tabular-nums text-slate-500">{cards.length}</span>
                  </header>
                  <ul className="min-h-24 space-y-2">
                    {cards.map((c) => (
                      <li
                        key={c.id}
                        draggable={canEdit}
                        onDragStart={() => setDragId(c.id)}
                        onDragEnd={() => { setDragId(null); setOverStage(null); }}
                        className={cn(
                          "rounded-lg border border-slate-200 bg-white p-3 shadow-sm",
                          canEdit && "cursor-grab active:cursor-grabbing",
                          dragId === c.id && "opacity-50",
                        )}
                      >
                        <Link href={`/candidates/${c.id}`} className="text-sm font-medium text-slate-900 hover:underline">{c.full_name}</Link>
                        {c.job_title && <p className="mt-0.5 truncate text-xs text-slate-500">{c.job_title}</p>}
                        {c.skills.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {c.skills.slice(0, 3).map((s) => <Badge key={s} className="text-[11px]">{s}</Badge>)}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
