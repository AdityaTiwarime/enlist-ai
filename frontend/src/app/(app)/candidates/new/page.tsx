"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, PageHeader } from "@/components/ui";
import { CandidateForm } from "@/components/app/candidate-form";
import { api } from "@/lib/api";
import type { CandidateSummary } from "@/lib/types";

function NewCandidate() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  return (
    <Card className="p-6">
      <CandidateForm
        defaultJobId={params.get("job") ?? undefined}
        submitLabel="Add candidate"
        onCancel={() => router.back()}
        onSubmit={async (values) => {
          const c = await api<CandidateSummary>("/candidates", { body: values });
          qc.invalidateQueries({ queryKey: ["candidates"] });
          qc.invalidateQueries({ queryKey: ["jobs"] });
          qc.invalidateQueries({ queryKey: ["dashboard"] });
          qc.invalidateQueries({ queryKey: ["stages"] });
          router.push(`/candidates/${c.id}`);
        }}
      />
    </Card>
  );
}

export default function NewCandidatePage() {
  return (
    <>
      <PageHeader title="Add candidate" description="You can upload their resume on the next screen." />
      <Suspense>
        <NewCandidate />
      </Suspense>
    </>
  );
}
