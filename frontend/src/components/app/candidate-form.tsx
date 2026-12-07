"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, ErrorNote, Field, Input, Select, Spinner } from "@/components/ui";
import { useJobOptions } from "@/lib/queries";
import type { CandidateInput, CandidateSummary } from "@/lib/types";

const optional = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v));

const schema = z.object({
  full_name: z.string().trim().min(1, "Enter a name").max(120),
  email: z.email("Enter a valid email"),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9+()\-\s]{6,32}$/.test(v), "Digits, spaces and + ( ) - only")
    .transform((v) => (v === "" ? null : v)),
  location: optional(120),
  source: optional(60),
  years_experience: z
    .union([z.literal(""), z.coerce.number().int().min(0, "0 or more").max(60, "60 at most")])
    .transform((v) => (v === "" ? null : v)),
  job_id: z.string().transform((v) => (v === "" ? null : v)),
});

type FormIn = z.input<typeof schema>;
type FormOut = z.output<typeof schema>;

interface Props {
  initial?: CandidateSummary;
  defaultJobId?: string;
  submitLabel: string;
  onSubmit: (values: CandidateInput) => Promise<void>;
  onCancel?: () => void;
}

type JobOption = { id: string; title: string; status: string };

// The job list loads first: a <select> whose default value has no matching option yet
// would silently show (and submit) "not linked".
export function CandidateForm(props: Props) {
  const jobs = useJobOptions();
  if (jobs.isLoading) return <Spinner />;
  return <CandidateFormInner {...props} jobs={jobs.data ?? []} />;
}

function CandidateFormInner({
  initial,
  defaultJobId,
  submitLabel,
  onSubmit,
  onCancel,
  jobs,
}: Props & { jobs: JobOption[] }) {
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: initial?.full_name ?? "",
      email: initial?.email ?? "",
      phone: initial?.phone ?? "",
      location: initial?.location ?? "",
      source: initial?.source ?? "",
      years_experience: initial?.years_experience ?? "",
      job_id: initial?.job_id ?? defaultJobId ?? "",
    },
  });
  const e = formState.errors;

  const submit = handleSubmit(async (values) => {
    setError(null);
    try {
      await onSubmit(values);
    } catch (err) {
      setError((err as Error).message);
    }
  });

  return (
    <form method="post" onSubmit={submit} className="space-y-5" noValidate>
      <ErrorNote message={error} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="full_name" error={e.full_name?.message}>
          <Input id="full_name" {...register("full_name")} />
        </Field>
        <Field label="Email" htmlFor="c_email" error={e.email?.message}>
          <Input id="c_email" type="email" {...register("email")} />
        </Field>
        <Field label="Phone" htmlFor="phone" error={e.phone?.message}>
          <Input id="phone" type="tel" {...register("phone")} />
        </Field>
        <Field label="Location" htmlFor="c_location" error={e.location?.message}>
          <Input id="c_location" {...register("location")} />
        </Field>
        <Field label="Years of experience" htmlFor="years_experience" error={e.years_experience?.message}>
          <Input id="years_experience" type="number" min={0} max={60} {...register("years_experience")} />
        </Field>
        <Field label="Source" htmlFor="source" hint="Referral, LinkedIn, careers page…" error={e.source?.message}>
          <Input id="source" {...register("source")} />
        </Field>
      </div>
      <Field label="Job" htmlFor="job_id">
        <Select id="job_id" {...register("job_id")}>
          <option value="">Not linked to a job</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
              {j.status !== "open" ? ` (${j.status})` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={formState.isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
