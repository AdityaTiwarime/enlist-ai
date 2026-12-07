"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  ErrorNote,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useIsAdmin, useMe } from "@/lib/queries";
import type { Role, User } from "@/lib/types";
import { formatDate, ROLE_LABELS } from "@/lib/utils";

const schema = z.object({
  full_name: z.string().trim().min(1, "Enter a name").max(120),
  email: z.email("Enter a valid email"),
  role: z.enum(["org_admin", "recruiter", "interviewer"]),
  password: z.string().min(12, "At least 12 characters").max(128),
});
type Values = z.infer<typeof schema>;

function AddMember({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { role: "recruiter" },
  });
  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api("/organizations/members", { body: v });
      qc.invalidateQueries({ queryKey: ["members"] });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  });
  const e = formState.errors;
  return (
    <form method="post" onSubmit={submit} className="space-y-4" noValidate>
      <ErrorNote message={error} />
      <Field label="Full name" htmlFor="m_name" error={e.full_name?.message}><Input id="m_name" {...register("full_name")} /></Field>
      <Field label="Work email" htmlFor="m_email" error={e.email?.message}><Input id="m_email" type="email" {...register("email")} /></Field>
      <Field label="Role" htmlFor="m_role">
        <Select id="m_role" {...register("role")}>
          <option value="recruiter">Recruiter: manages jobs and candidates</option>
          <option value="interviewer">Interviewer: views candidates, adds notes</option>
          <option value="org_admin">Admin: everything, plus team and audit log</option>
        </Select>
      </Field>
      <Field label="Temporary password" htmlFor="m_password" error={e.password?.message} hint="Share it with them privately. They can sign in straight away.">
        <Input id="m_password" type="password" autoComplete="new-password" {...register("password")} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={formState.isSubmitting}>Add member</Button>
      </div>
    </form>
  );
}

export default function TeamPage() {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const me = useMe();
  const [adding, setAdding] = useState(false);
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => api<User[]>("/organizations/members"),
    enabled: isAdmin,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: Role; is_active?: boolean }) =>
      api(`/organizations/members/${id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["members"] }),
  });

  if (!isAdmin) return <ErrorNote message="Only admins can manage the team." />;

  return (
    <>
      <PageHeader
        title="Team"
        description="Who can use this workspace, and what they can do."
        actions={<Button onClick={() => setAdding(true)}><UserPlus className="size-4" /> Add member</Button>}
      />
      <ErrorNote message={members.error?.message ?? update.error?.message} />
      {members.isLoading ? <Spinner /> : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {members.data?.map((m) => {
              const self = m.id === me.data?.user.id;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <Avatar name={m.full_name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">
                      {m.full_name} {self && <span className="text-xs font-normal text-slate-500">(you)</span>}
                      {!m.is_active && <Badge tone="amber" className="ml-2">Deactivated</Badge>}
                    </p>
                    <p className="text-sm text-slate-500">{m.email} · joined {formatDate(m.created_at)}</p>
                  </div>
                  <Select
                    aria-label={`Role for ${m.full_name}`}
                    value={m.role}
                    disabled={self || update.isPending}
                    onChange={(e) => update.mutate({ id: m.id, role: e.target.value as Role })}
                    className="w-40"
                  >
                    {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                  {!self && (
                    <Button
                      size="sm"
                      variant={m.is_active ? "danger" : "secondary"}
                      onClick={() => update.mutate({ id: m.id, is_active: !m.is_active })}
                    >
                      {m.is_active ? "Deactivate" : "Reactivate"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a team member">
        <AddMember onDone={() => setAdding(false)} />
      </Dialog>
    </>
  );
}
