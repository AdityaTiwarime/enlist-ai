import path from "node:path";
import { expect, test } from "@playwright/test";

// Phase 1 acceptance: a recruiter can sign up (creating an organization), sign in, create a
// job, manage candidates (resume, skills, stage, notes) and add a teammate.
const run = Date.now().toString(36);
const admin = { name: "Asha Rao", email: `asha.${run}@acme-e2e.example.com`, password: "Correct-Horse-Battery-9" };
const recruiter = { name: "Ravi Kumar", email: `ravi.${run}@acme-e2e.example.com`, password: "Another-Long-Passphrase-4" };

test.describe.configure({ mode: "serial" });

test("register an organization and land on the dashboard", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Company name").fill(`Acme ${run}`);
  await page.getByLabel("Your name").fill(admin.name);
  await page.getByLabel("Work email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Create workspace" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Good to see you, Asha" })).toBeVisible();
  await expect(page.getByTestId("org-name").first()).toHaveText(`Acme ${run}`);
});

test("full recruiter flow", async ({ page }) => {
  // Sign in (also proves the session survives a fresh page through the refresh cookie).
  await page.goto("/login?next=/jobs");
  await page.getByLabel("Work email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/jobs$/);

  // Create a job.
  await page.getByRole("link", { name: "New job" }).first().click();
  await page.getByLabel("Job title").fill("Backend Engineer");
  await page.getByLabel("Location").fill("Bengaluru");
  await page.getByLabel("Minimum experience (years)").fill("2");
  await page.getByLabel("Maximum experience (years)").fill("5");
  const skills = page.getByLabel("Required skills");
  for (const s of ["Python", "FastAPI", "PostgreSQL"]) {
    await skills.fill(s);
    await skills.press("Enter");
  }
  await page.getByLabel("Description").fill("Build and run our hiring APIs.");
  await page.getByRole("button", { name: "Create job" }).click();
  await expect(page.getByRole("heading", { name: "Backend Engineer" })).toBeVisible();
  await expect(page.getByText("2–5 years")).toBeVisible();

  // Add a candidate to it.
  await page.getByRole("link", { name: "Add candidate" }).click();
  await page.getByLabel("Full name").fill("Priya Sharma");
  await page.getByLabel("Email").fill(`priya.${run}@example.com`);
  await page.getByLabel("Years of experience").fill("4");
  await page.getByLabel("Source").fill("Referral");
  await expect(page.getByLabel("Job")).toHaveValue(/.+/);
  await page.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: "Priya Sharma" })).toBeVisible();

  // Upload a resume; skills are suggested, not confirmed.
  await page.getByTestId("resume-input").setInputFiles(path.join(__dirname, "fixtures/sample-resume.pdf"));
  await expect(page.getByText("sample-resume.pdf")).toBeVisible();
  const suggested = page.getByTestId("suggested-skills");
  await expect(suggested).toContainText("FastAPI");
  await page.getByRole("button", { name: "Confirm FastAPI" }).click();
  await expect(page.getByTestId("confirmed-skills")).toContainText("FastAPI");

  // Move to the next stage with a reason, and leave a note.
  const stage = page.getByLabel("Move to stage");
  const options = await stage.locator("option").allTextContents();
  await stage.selectOption({ label: options[1]! });
  await page.getByLabel("Reason (optional)").fill("Strong API background");
  await page.getByRole("button", { name: "Move candidate" }).click();
  await expect(page.getByLabel("Stage history")).toContainText("Strong API background");
  await page.getByLabel("New note").fill("Great communicator in the intro call.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Great communicator in the intro call.")).toBeVisible();

  // The list filters by skill.
  await page.getByRole("link", { name: "Candidates", exact: true }).click();
  await expect(page).toHaveURL(/\/candidates$/);
  await page.getByLabel("Filter by skill").fill("fastapi");
  await expect(page.getByRole("row", { name: /Priya Sharma/ })).toBeVisible();
  await page.getByLabel("Filter by skill").fill("cobol");
  await expect(page.getByText("No candidates match")).toBeVisible();

  // Pipeline shows her in the new stage.
  await page.getByRole("link", { name: "Pipeline" }).click();
  await expect(page.getByRole("region", { name: options[1]! })).toContainText("Priya Sharma");

  // Add a recruiter; it shows in the audit log.
  await page.getByRole("link", { name: "Team" }).click();
  await page.getByRole("button", { name: "Add member" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a team member" });
  await dialog.getByLabel("Full name").fill(recruiter.name);
  await dialog.getByLabel("Work email").fill(recruiter.email);
  await dialog.getByLabel("Temporary password").fill(recruiter.password);
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText(recruiter.email)).toBeVisible();
  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByText("candidate.resume_uploaded")).toBeVisible();

  await page.screenshot({ path: "e2e-results/audit.png", fullPage: true });
});

test("the new recruiter signs in and sees the shared pipeline, but no admin pages", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(recruiter.email);
  await page.getByLabel("Password").fill(recruiter.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: "Team" })).toHaveCount(0);
  await page.getByRole("link", { name: "Candidates", exact: true }).click();
  await expect(page).toHaveURL(/\/candidates$/);
  await expect(page.getByRole("row", { name: /Priya Sharma/ })).toBeVisible();
  await page.screenshot({ path: "e2e-results/candidates.png", fullPage: true });

  // Signing out ends the session; protected pages send you to sign in.
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
});
