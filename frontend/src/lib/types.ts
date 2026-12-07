export type Role = "org_admin" | "recruiter" | "interviewer";

export interface User {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface Me {
  user: User;
  organization: Organization;
}

export type JobStatus = "draft" | "open" | "closed";
export type EmploymentType = "full_time" | "part_time" | "contract" | "internship";

export interface Job {
  id: string;
  title: string;
  description: string;
  required_skills: string[];
  preferred_skills: string[];
  min_experience_years: number | null;
  max_experience_years: number | null;
  location: string | null;
  employment_type: EmploymentType;
  interview_rounds: string[];
  status: JobStatus;
  created_at: string;
  updated_at: string;
  candidate_count: number;
}

export type JobInput = Omit<Job, "id" | "created_at" | "updated_at" | "candidate_count">;

export interface Page<T> {
  items: T[];
  total: number;
}

export type CandidateStatus = "active" | "hired" | "rejected" | "withdrawn";

export interface CandidateSummary {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  location: string | null;
  years_experience: number | null;
  source: string | null;
  status: CandidateStatus;
  job_id: string | null;
  job_title: string | null;
  stage_id: string;
  stage_name: string;
  skills: string[];
  created_at: string;
  updated_at: string;
}

export interface Skill {
  name: string;
  source: "resume_extracted" | "manual";
  verified: boolean;
}

export interface CandidateDetail extends CandidateSummary {
  skill_details: Skill[];
  resume: {
    id: string;
    filename: string;
    content_type: string;
    size_bytes: number;
    parse_status: "parsed" | "failed";
    created_at: string;
  } | null;
  resume_text_preview: string | null;
  history: { from_stage: string | null; to_stage: string; moved_by_email: string | null; note: string | null; created_at: string }[];
  notes: { id: string; body: string; author_email: string | null; created_at: string }[];
}

export interface CandidateInput {
  full_name: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  years_experience?: number | null;
  source?: string | null;
  job_id?: string | null;
  status?: CandidateStatus;
}

export interface Stage {
  id: string;
  name: string;
  position: number;
  is_terminal: boolean;
  candidate_count: number;
}

export interface DashboardSummary {
  open_jobs: number;
  active_candidates: number;
  candidates_added_7d: number;
  hired: number;
  pipeline: { stage_id: string; name: string; count: number }[];
  recent_activity: { candidate_id: string; candidate_name: string; to_stage: string; created_at: string }[];
}

export interface AuditEntry {
  id: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
