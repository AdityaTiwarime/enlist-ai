"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Card, PageHeader } from "@/components/ui";
import { JobForm } from "@/components/app/job-form";
import { api } from "@/lib/api";
import type { Job } from "@/lib/types";

export default function NewJobPage() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader title="New job" description="Describe the role so everyone evaluates against the same bar." />
      <Card className="p-6">
        <JobForm
          submitLabel="Create job"
          onCancel={() => router.back()}
          onSubmit={async (values) => {
            const job = await api<Job>("/jobs", { body: values });
            await qc.invalidateQueries({ queryKey: ["jobs"] });
            qc.invalidateQueries({ queryKey: ["dashboard"] });
            router.push(`/jobs/${job.id}`);
          }}
        />
      </Card>
    </>
  );
}
