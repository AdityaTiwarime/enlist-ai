"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { AuthShell } from "@/components/app/auth-shell";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

// Mirrors the API's rules so people see problems before submitting; the API still decides.
const schema = z
  .object({
    organization_name: z.string().trim().min(2, "At least 2 characters").max(120),
    full_name: z.string().trim().min(1, "Enter your name").max(120),
    email: z.email("Enter a valid email"),
    password: z.string().min(12, "At least 12 characters").max(128),
  })
  .refine(
    (v) => {
      const local = v.email.split("@")[0]?.toLowerCase() ?? "";
      return !(local.length >= 4 && v.password.toLowerCase().includes(local));
    },
    { path: ["password"], message: "Password must not contain your email address" },
  );
type Values = z.infer<typeof schema>;

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const setToken = useAuthStore((s) => s.setAccessToken);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await api<{ access_token: string }>("/auth/register", {
        body: values,
        auth: false,
      });
      qc.clear();
      setToken(res.access_token);
      router.replace("/dashboard");
    } catch (e) {
      setError((e as Error).message);
    }
  });

  const e = formState.errors;
  return (
    <AuthShell
      title="Create your workspace"
      subtitle="You'll be the admin. Invite your team afterwards."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-brand-600 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorNote message={error} />
        <Field label="Company name" htmlFor="organization_name" error={e.organization_name?.message}>
          <Input id="organization_name" autoComplete="organization" {...register("organization_name")} />
        </Field>
        <Field label="Your name" htmlFor="full_name" error={e.full_name?.message}>
          <Input id="full_name" autoComplete="name" {...register("full_name")} />
        </Field>
        <Field label="Work email" htmlFor="email" error={e.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...register("email")} />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          error={e.password?.message}
          hint="12 characters or more. A passphrase works well."
        >
          <Input id="password" type="password" autoComplete="new-password" {...register("password")} />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Create workspace
        </Button>
      </form>
    </AuthShell>
  );
}
