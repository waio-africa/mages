# Decoupled Deployment: WAIO Public Site + Mages Portal (Vercel + GitHub)

The public website (`wafricanio.org`) and the learning portal (`mages.wafricanio.org`) are deployed as **two independent Vercel projects** backed by MongoDB Atlas and GitHub Actions (zero VPS, zero cPanel required; Namecheap is used only for DNS).

---

## 1. Vercel Project 1 — `wafricanio.org` (Public Static Site)

- **Repository**: this repo (`olympiadml`)
- **Framework**: Other (configured via `vercel.json`)
- **Build command**: `cd web && npm install && npm run build:site`
- **Output directory**: `web/dist-site`
- **Environment Variables**:
  | Variable | Value | Purpose |
  |---|---|---|
  | `VITE_SITE_URL` | `https://wafricanio.org` | Canonical site URL |
  | `VITE_MAGES_URL` | `https://mages.wafricanio.org` | Cross-links from site → Mages |
  | `VITE_API_URL` | `https://mages.wafricanio.org` | Sends `/accreditation` to Mages Admin (omit to fall back to Formspree) |
- **Domains**: `wafricanio.org`, `www.wafricanio.org` (redirect to apex).

---

## 2. Vercel Project 2 — `mages.wafricanio.org` (Mages Portal + FastAPI)

- **Repository**: `WAIOl-OGR/mages` (standalone private repository)
- **Framework**: Other (configured via `vercel.json` in `WAIOl-OGR/mages`)
- **Environment Variables**:
  | Variable | Required | Value / Notes |
  |---|---|---|
  | `MONGODB_URI` | **Yes** | Production MongoDB Atlas connection string |
  | `WAIO_SECRET` | **Yes** | 64-char hex (`python3 -c "import secrets; print(secrets.token_hex(32))"`) |
  | `WAIO_CODE_PEPPER` | **Yes** | Keep unchanged once students exist! |
  | `WAIO_ALLOWED_ORIGINS` | **Yes** | `https://wafricanio.org,https://mages.wafricanio.org` |
  | `VITE_SITE_URL` | **Yes** | `https://wafricanio.org` |
  | `VITE_MAGES_URL` | **Yes** | `https://mages.wafricanio.org` |
  | `WAIO_JUDGE_BACKEND` | Optional | `github_actions` ($0 Docker runner) or `judge0` (default) |
  | `WAIO_BRIDGE_SECRET` | If `github_actions` | Shared HMAC secret between Mages and the private grader repo |
  | `GITHUB_TOKEN` | If `github_actions` or GitHub Sync | Fine-grained PAT (`actions:write` on grader repo, `contents:read` on content repos) |
  | `GITHUB_GRADER_REPO` | If `github_actions` | e.g. `WAIOl-OGR/mages-grader` (must be **private**) |
  | `WAIO_GITHUB_WEBHOOK_SECRET` | If GitHub Sync | Shared secret for `POST /api/sync/github` |
  | `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN` | If `judge0` | Optional Judge0 VPS for 1–3s live contest grading |
- **Domain**: `mages.wafricanio.org`.

---

## 3. Namecheap DNS Setup

In Namecheap → Domain List → `wafricanio.org` → **Advanced DNS**:
1. `A` record `@` → `76.76.21.21` (Vercel Project 1)
2. `CNAME` record `www` → `cname.vercel-dns.com.` (Vercel Project 1)
3. `CNAME` record `mages` → `cname.vercel-dns.com.` (Vercel Project 2)

---

## 4. Private GitHub Grader Repo (`WAIO_JUDGE_BACKEND=github_actions`)

1. Create a **private** repo (e.g. `WAIOl-OGR/mages-grader`).
2. Copy `deploy/github/grade-submission.yml` → `.github/workflows/grade-submission.yml` and `deploy/github/runner_grade.py` → `runner_grade.py`.
3. Add repository secrets:
   - `MAGES_URL` = `https://mages.wafricanio.org`
   - `WAIO_BRIDGE_SECRET` = same secret set in Vercel Project 2.

---

## 5. GitHub Content Auto-Sync Repo

1. In your country/global content repo, add `deploy/github/sync-mages.yml` → `.github/workflows/sync-mages.yml`.
2. Add repository secrets:
   - `MAGES_URL` = `https://mages.wafricanio.org`
   - `MAGES_SYNC_SECRET` = same value as `WAIO_GITHUB_WEBHOOK_SECRET` in Vercel Project 2.
3. Register the repo under Mages → Coach Workspace → **GitHub Sync** (or Admin → **GitHub Sync**) and click **Sync now** to verify.
