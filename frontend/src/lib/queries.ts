"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Job, Me, Page, Stage } from "./types";

export const useMe = () =>
  useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/auth/me"), staleTime: 60_000 });

export const useStages = () =>
  useQuery({ queryKey: ["stages"], queryFn: () => api<Stage[]>("/hiring-stages") });

export const useJobOptions = () =>
  useQuery({
    queryKey: ["jobs", "options"],
    queryFn: () => api<Page<Job>>("/jobs", { query: { limit: 100 } }),
    select: (page) => page.items.map((j) => ({ id: j.id, title: j.title, status: j.status })),
  });

/** Recruiters and admins change hiring data; interviewers only read and add notes. */
export function useCanEdit() {
  const { data } = useMe();
  return data?.user.role === "org_admin" || data?.user.role === "recruiter";
}

export function useIsAdmin() {
  const { data } = useMe();
  return data?.user.role === "org_admin";
}
