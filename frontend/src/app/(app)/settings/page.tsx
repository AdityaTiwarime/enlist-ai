"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, CardHeader, ErrorNote, Field, Input, PageHeader, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useIsAdmin, useMe } from "@/lib/queries";
import type { Me, Organization } from "@/lib/types";
import { formatDate } from "@/lib/utils";

function OrgForm({ org }: { org: Organization }) {
  const qc = useQueryClient();
  const [name, setName] = useState(org.name);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => api<Organization>("/organizations/current", { method: "PATCH", body: { name } }),
    onSuccess: (updated) => {
      qc.setQueryData<Me>(["me"], (old) => old && { ...old, organization: updated });
      setSaved(true);
    },
  });
  return (
    <form method="post" onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate(); }} className="space-y-4 px-5 py-5">
      <ErrorNote message={save.error?.message} />
      <Field label="Workspace name" htmlFor="org_name">
        <Input id="org_name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} />
      </Field>
      <p className="text-sm text-slate-500">ID <code className="font-mono text-xs">{org.slug}</code> · created {formatDate(org.created_at)}</p>
      <div className="flex items-center justify-end gap-3">
        {saved && <span className="text-sm text-emerald-600" role="status">Saved</span>}
        <Button type="submit" loading={save.isPending} disabled={name.trim().length < 2 || name.trim() === org.name}>Save</Button>
      </div>
    </form>
  );
}

export default function SettingsPage() {
  const me = useMe();
  const isAdmin = useIsAdmin();
  if (!me.data) return <Spinner />;
  if (!isAdmin) return <ErrorNote message="Only admins can change workspace settings." />;
  return (
    <>
      <PageHeader title="Settings" />
      <Card className="max-w-2xl">
        <CardHeader title="Workspace" description="Shown to your team in the sidebar." />
        <OrgForm org={me.data.organization} />
      </Card>
    </>
  );
}
