"use client";

import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { Button, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import { TagInput } from "@/components/ui/tag-input";
import type { Job, JobInput } from "@/lib/types";

const years = z
  .union([z.literal(""), z.coerce.number().int().min(0, "0 or more").max(50, "50 at most")])
  .transform((v) => (v === "" ? null : v));

const schema = z
  .object({
    title: z.string().trim().min(2, "At least 2 characters").max(160),
    description: z.string().max(20000),
    location: z.string().trim().max(120),
    employment_type: z.enum(["full_time", "part_time", "contract", "internship"]),
    status: z.enum(["draft", "open", "closed"]),
    min_experience_years: years,
    max_experience_years: years,
    required_skills: z.array(z.string()).max(40),
    preferred_skills: z.array(z.string()).max(40),
    interview_rounds: z.array(z.string()).max(10, "10 rounds at most"),
  })
  .refine(
    (v) =>
      v.min_experience_years === null ||
      v.max_experience_years === null ||
      v.min_experience_years <= v.max_experience_years,
    { path: ["max_experience_years"], message: "Must be at least the minimum" },
  );

type FormIn = z.input<typeof schema>;
type FormOut = z.output<typeof schema>;

export function JobForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Job;
  submitLabel: string;
  onSubmit: (values: JobInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const { register, control, handleSubmit, formState } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      location: initial?.location ?? "",
      employment_type: initial?.employment_type ?? "full_time",
      status: initial?.status ?? "open",
      min_experience_years: initial?.min_experience_years ?? "",
      max_experience_years: initial?.max_experience_years ?? "",
      required_skills: initial?.required_skills ?? [],
      preferred_skills: initial?.preferred_skills ?? [],
      interview_rounds: initial?.interview_rounds ?? ["Screening", "Technical", "Final"],
    },
  });
  const e = formState.errors;

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      await onSubmit({ ...v, location: v.location || null });
    } catch (err) {
      setError((err as Error).message);
    }
  });

  return (
    <form method="post" onSubmit={submit} className="space-y-5" noValidate>
      <ErrorNote message={error} />
      <Field label="Job title" htmlFor="title" error={e.title?.message}>
        <Input id="title" placeholder="Senior Backend Engineer" {...register("title")} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Location" htmlFor="location" error={e.location?.message}>
          <Input id="location" placeholder="Bengaluru · Hybrid" {...register("location")} />
        </Field>
        <Field label="Employment type" htmlFor="employment_type">
          <Select id="employment_type" {...register("employment_type")}>
            <option value="full_time">Full-time</option>
            <option value="part_time">Part-time</option>
            <option value="contract">Contract</option>
            <option value="internship">Internship</option>
          </Select>
        </Field>
        <Field label="Status" htmlFor="status">
          <Select id="status" {...register("status")}>
            <option value="open">Open</option>
            <option value="draft">Draft</option>
            <option value="closed">Closed</option>
          </Select>
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Minimum experience (years)" htmlFor="min_experience_years" error={e.min_experience_years?.message}>
          <Input id="min_experience_years" type="number" min={0} max={50} {...register("min_experience_years")} />
        </Field>
        <Field label="Maximum experience (years)" htmlFor="max_experience_years" error={e.max_experience_years?.message}>
          <Input id="max_experience_years" type="number" min={0} max={50} {...register("max_experience_years")} />
        </Field>
      </div>
      <Field label="Required skills" htmlFor="required_skills" hint="Press Enter after each skill.">
        <Controller
          control={control}
          name="required_skills"
          render={({ field }) => (
            <TagInput id="required_skills" value={field.value} onChange={field.onChange} placeholder="Python, FastAPI…" />
          )}
        />
      </Field>
      <Field label="Preferred skills" htmlFor="preferred_skills">
        <Controller
          control={control}
          name="preferred_skills"
          render={({ field }) => (
            <TagInput id="preferred_skills" value={field.value} onChange={field.onChange} placeholder="Kubernetes…" />
          )}
        />
      </Field>
      <Field label="Interview rounds" htmlFor="interview_rounds" error={e.interview_rounds?.message} hint="In the order they happen.">
        <Controller
          control={control}
          name="interview_rounds"
          render={({ field }) => (
            <TagInput id="interview_rounds" value={field.value} onChange={field.onChange} max={10} />
          )}
        />
      </Field>
      <Field label="Description" htmlFor="description" error={e.description?.message}>
        <Textarea id="description" rows={8} placeholder="What the role is, what success looks like…" {...register("description")} />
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
