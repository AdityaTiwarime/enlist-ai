"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, Card, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useIsAdmin } from "@/lib/queries";
import type { AuditEntry } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

const PAGE = 50;

export default function AuditPage() {
  const isAdmin = useIsAdmin();
  const [offset, setOffset] = useState(0);
  const { data, isLoading, error } = useQuery({
    queryKey: ["audit", offset],
    queryFn: () => api<{ items: AuditEntry[]; total: number }>("/audit-logs", { query: { limit: PAGE, offset } }),
    enabled: isAdmin,
    placeholderData: keepPreviousData,
  });

  if (!isAdmin) return <ErrorNote message="Only admins can see the audit log." />;

  return (
    <>
      <PageHeader title="Audit log" description="Every sign-in and change in this workspace, newest first." />
      <ErrorNote message={error?.message} />
      {isLoading || !data ? <Spinner /> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">When</th>
                  <th className="px-5 py-3 font-medium">Who</th>
                  <th className="px-5 py-3 font-medium">Action</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">{formatDateTime(a.created_at)}</td>
                    <td className="px-5 py-3 text-slate-700">{a.actor_email ?? "—"}</td>
                    <td className="px-5 py-3"><code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{a.action}</code></td>
                    <td className="max-w-md truncate px-5 py-3 font-mono text-xs text-slate-500" title={JSON.stringify(a.details)}>
                      {Object.keys(a.details).length ? JSON.stringify(a.details) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
            <span>{data.total} events</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>Newer</Button>
              <Button size="sm" variant="secondary" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Older</Button>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}
