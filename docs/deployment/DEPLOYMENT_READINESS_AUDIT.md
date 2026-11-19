# IDM CRM — Deployment Readiness Audit: Vercel & Render
**Application:** IntelEra DM Portal (IDM CRM)  
**Date:** November 19, 2026  
**Status:** Audit Complete — Awaiting Authorization  
**Target Environments:**  
- **Frontend:** Vercel (Static SPA Build)  
- **Backend:** Render (FastAPI Web Service)  
- **Database / Auth / Storage:** Supabase (Existing Cloud Project)  
- **Future Infrastructure:** AWS (ECS/Fargate, RDS, S3, CloudFront)

---

## Executive Summary

This comprehensive audit evaluates the technical readiness of the IntelEra DM Portal codebase for production deployment to **Vercel** (frontend) and **Render** (backend) while retaining the existing **Supabase** instance.

The application architecture is well-structured, modern, and largely deployment-ready. Both frontend and backend test suites pass with 100% success (62/62 frontend unit tests, 68/68 backend integration tests). Multi-tenant isolation and Row Level Security (RLS) policies are active and verified across all 11 database migrations.

However, deployment cannot succeed cleanly without resolving **3 critical blockers** and addressing **3 high-priority operational items**:
1. **Critical:** Backend CORS is hardcoded to `localhost:5173` and `127.0.0.1:5173`. Any Vercel domain will be blocked.
2. **Critical:** Frontend service clients default to `http://localhost:8000` when `VITE_API_BASE_URL` is omitted. Vercel deployment requires this environment variable to target the Render backend.
3. **Critical:** Vercel SPA routing requires a rewrite configuration (`vercel.json`), or browser refresh on non-root routes (`/admin`, `/client`, etc.) will return HTTP 404.
4. **High:** Render backend runs APScheduler in-process. Deploying with multiple workers will cause duplicate polling and database lock contention; single-worker deployment (`--workers 1`) is required.
5. **High:** Google Sheets sync requires a service account JSON file. Render native *Secret Files* must be used, or an env-based JSON string fallback should be supported.
6. **High:** Supabase Auth URL configuration must include the Vercel production domain and wildcard redirect paths.

---

## 1. Existing Architecture

```mermaid
flowchart TD
    subgraph ClientBrowser [Browser / Client]
        FE[React 18 + Vite SPA]
    end

    subgraph HostingPlatforms [Target Hosting]
        Vercel[Vercel Static Edge Network]
        Render[Render Web Service - FastAPI ASGI]
    end

    subgraph BackendServices [Backend Components]
        API[FastAPI REST API /api/v1]
        Scheduler[In-Process APScheduler]
    end

    subgraph DataPlane [Supabase Cloud]
        Auth[Supabase GoTrue Auth]
        Postgres[PostgreSQL + Multi-Tenant RLS]
        Storage[Supabase Storage Buckets]
    end

    subgraph External [Google Cloud]
        GSheets[Google Sheets API v4]
    end

    FE -->|Serves Static Assets| Vercel
    FE -->|Direct Auth Session & Storage| Auth
    FE -->|Bearer Token HTTP Calls| Render
    Render --> API
    API -->|Async Client - User Context JWT| Postgres
    API -->|Service Role Client - Admin Context| Postgres
    API -->|Service Account JWT| GSheets
    Scheduler -->|Sync Tasks with DB Locks| Postgres
    Scheduler -->|Sync Tasks| GSheets
    FE -->|Media & Document Access| Storage
```

- **Frontend:** Single Page Application built with React 18, TypeScript, Tailwind CSS, and Vite.
- **Backend:** Python 3.11+ / FastAPI application utilizing `pydantic-settings`, `httpx`, `asyncpg`/Supabase PostgREST clients, and `apscheduler`.
- **Database / Auth:** PostgreSQL managed by Supabase, enforcing multi-tenant client isolation via RLS policies (`client_id` binding). Auth handled via JWTs issued by Supabase GoTrue.
- **Storage:** Supabase Storage for client logos, media assets, and calendar imports.
- **Integrations:** Google Sheets API via `google-api-python-client` with Service Account authentication.

---

## 2. Frontend Deployment Readiness (Vercel)

| Dimension | Status | Audit Findings |
|---|---|---|
| **Build Tooling** | **Ready** | `vite build` creates a pure static bundle in `frontend/dist`. Zero server runtime requirements. |
| **Dependencies** | **Ready** | Node 18+ compatible. No native binary dependencies or platform-specific builds. |
| **SPA Routing** | **Action Required** | Uses `react-router-dom` in HTML5 History mode. Deep links (e.g. `/admin/clients`, `/client/dashboard`) will fail with 404 on page refresh unless `vercel.json` rewrites all requests to `/index.html`. |
| **Asset Paths** | **Ready** | Relative and base-root asset imports configured cleanly in Vite (`/assets/...`). |
| **Environment Handling** | **Action Required** | Variables are injected at build time via `VITE_*`. Requires setting `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_API_BASE_URL` in Vercel Project Settings. Missing `frontend/.env.example` in repo. |
| **Test Suite** | **Ready** | 62 passing unit/integration tests with Vitest. |

---

## 3. Backend Deployment Readiness (Render)

| Dimension | Status | Audit Findings |
|---|---|---|
| **ASGI Server** | **Ready** | Application entry point is `app.main:app`. Can be run with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. |
| **Python Dependencies** | **Ready** | `backend/requirements.txt` is pinned and complete. Python 3.11 specified. |
| **Port Binding** | **Ready** | Render dynamically injects `$PORT`. The startup command must bind to `--port $PORT`. |
| **Health Check** | **Ready** | `GET /health` returns `{"status": "healthy", "application": "..."}` with HTTP 200 without touching database or leaking secrets. Ideal for Render health probe. |
| **In-Memory State** | **Low Risk** | Application is mostly stateless. Background sync jobs use DB leases (`campaign_sync_locks`). Lifespan event initializes the scheduler in-process. |
| **Worker Process Limit** | **Action Required** | Because APScheduler runs inside FastAPI lifespan, running multiple uvicorn workers (`--workers > 1`) will instantiate multiple schedulers that poll simultaneously. Render command must specify `--workers 1`. |
| **Filesystem Persistence** | **Ready** | Application has no local file persistence requirements except temporary reading of the Google Service Account JSON file. |

---

## 4. Environment Variable Inventory

> **Note:** As mandated by rule 8 and 11, NO real secret values, credentials, or production tokens are included.

### Frontend (`frontend/.env`)
| Variable | Required | Purpose | Production Target |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Supabase API URL | Supabase Project URL (`https://<id>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase Anon Key (publicly safe) | Supabase Project Anon Key |
| `VITE_API_BASE_URL` | Yes | Backend API Endpoint | Render Web Service URL (`https://<service>.onrender.com`) |

### Backend (`backend/.env`)
| Variable | Required | Purpose | Production Target |
|---|---|---|---|
| `APP_NAME` | No | Application descriptor in logs/health | `IntelEra DM Portal API` |
| `ENVIRONMENT` | Yes | Runtime environment | `production` |
| `DEBUG` | Yes | Controls debug logging and error details | `False` |
| `SUPABASE_URL` | Yes | Supabase Project REST/Auth base | `https://<id>.supabase.co` |
| `SUPABASE_KEY` | Yes | Supabase Anon/Public Key | Supabase Project Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Privileged server-side key for admin & bypass RLS sync | Supabase Service Role Key (Render Secret) |
| `CORS_ORIGINS` | **Yes (New)** | Allowed frontend origins (comma-separated or JSON) | `https://<vercel-domain>.vercel.app` |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | Conditional | Local filesystem path to Google service account JSON | Path to Render Secret File (e.g. `/etc/secrets/google-service-account.json`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Conditional | Stringified JSON of Google service account (alternative) | Raw JSON text in Render Secret environment variable |
| `LEAD_SYNC_INTERVAL_MINUTES` | No | Background sync cadence | Default `30` |

---

## 5. API Endpoint and Frontend Integration Analysis

1. **Authentication Flow:**
   - Frontend signs in directly via Supabase Auth client (`supabase.auth.signInWithPassword`).
   - Frontend extracts JWT access token from session.
   - All requests to the backend (`/api/v1/...`) pass `Authorization: Bearer <token>`.
   - Backend `get_current_user` dependency verifies JWT signature and extracts user metadata (`sub`, `email`, role).
2. **Service Clients Inspected:**
   - `auth.service.ts`: Direct Supabase Auth.
   - `calendar.service.ts`: Calls `${API_BASE_URL}/api/v1/admin/calendar` and `/client/calendar`.
   - `campaign.service.ts`: Direct Supabase client for campaign queries.
   - `clientPortal.service.ts`: Calls `${API_BASE_URL}/api/v1/client/...`.
   - `client.service.ts`: Calls `${API_BASE_URL}/api/v1/admin/clients`.
   - `content.service.ts`: Calls `${API_BASE_URL}/api/v1/admin/content`.
   - `lead.service.ts`: Calls `${API_BASE_URL}/api/v1/leads`.
   - `sync.service.ts`: Calls `${API_BASE_URL}/api/v1/admin/sync`.
3. **Findings:**
   - In all service modules, `API_BASE_URL` is resolved via:
     ```typescript
     const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
     ```
   - If `VITE_API_BASE_URL` is missing during the Vercel build, the frontend compiles with `http://localhost:8000`, causing immediate network connection failures for users. Setting this variable in Vercel is mandatory.

---

## 6. Supabase Authentication & Redirect Requirements

1. **Token Lifetime & Storage:**
   - Stored in browser `localStorage` by `@supabase/supabase-js`.
   - Handled cleanly on the frontend. Refresh tokens renew automatically.
2. **URL Configuration in Supabase Dashboard:**
   - **Site URL:** Currently set to `http://localhost:5173`. Must be updated to the production frontend domain (e.g., `https://crm.intelera.com` or `https://<project>.vercel.app`).
   - **Redirect URLs:** Must include:
     - `https://<project>.vercel.app/**`
     - `https://*.vercel.app/**` (for preview deployments, if desired)
     - `http://localhost:5173/**` (retained for local development)
   - If redirects are not configured, password reset links, magic links, or OAuth flows will fail or redirect to localhost.

---

## 7. CORS Configuration Findings

### Current Code (`backend/app/main.py:43-52`)
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```
### Impact
- **Severity: CRITICAL BLOCKER.**
- Browsers enforce Cross-Origin Resource Sharing. Any request initiated from `https://your-app.vercel.app` to the Render backend will receive a CORS rejection header (HTTP 403 / No 'Access-Control-Allow-Origin' header).
- **Required Code Change:**
  - Introduce `CORS_ORIGINS` in `backend/app/core/config.py` (parsed as a list of strings).
  - Update `backend/app/main.py` to use `settings.CORS_ORIGINS` and optionally support `allow_origin_regex` for Vercel preview environments (`https://.*\.vercel\.app`).

---

## 8. Google Service Account Deployment Strategy

### Current Code (`backend/app/services/google_sheets_service.py:48-52`)
```python
creds = service_account.Credentials.from_service_account_file(
    settings.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes=SCOPES
)
```
### Options for Render:
1. **Option A: Render Secret File (Recommended — Zero Code Change)**
   - Render provides a feature called **Secret Files**.
   - Upload the service account JSON file in the Render Dashboard with file path: `/etc/secrets/google-service-account.json`.
   - Set the Render environment variable:
     `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/secrets/google-service-account.json`.
   - The code will read it transparently with zero risk of git leakage.
2. **Option B: Dual-Mode Credential Loading (Future AWS-Ready)**
   - Enhance `google_sheets_service.py` to check for `GOOGLE_SERVICE_ACCOUNT_JSON` string in environment variables (using `service_account.Credentials.from_service_account_info(json.loads(...))`) if the file is absent.
   - This provides maximum portability for AWS Lambda, ECS task definitions, and containerized cloud setups.

---

## 9. APScheduler Risks & Recommendation

### Current Architecture (`backend/app/services/scheduler_service.py`)
- Background sync scheduler runs in the same process as FastAPI via `asynccontextmanager lifespan`.
- Triggered on startup: `scheduler.start()`.
- Runs `sync_all_active_campaigns` every `N` minutes.
- Utilizes database-backed distributed lock `acquire_campaign_sync_lock` (migration `009_campaign_sync_locks.sql`) with a 900-second lease to prevent parallel runs on the same campaign.

### Deployment Risks on Render:
- **Worker Concurrency:** If Render's start command uses `uvicorn --workers 2` (or more), each worker executes `lifespan` and starts its own APScheduler. While the DB lock prevents duplicate campaign processing, multiple workers will generate redundant database queries and lock conflict warnings every tick.
- **Spin-down on Free Tier:** If deployed on Render's Free tier, the web service suspends after 15 minutes of inactivity. Background scheduler tasks will halt until an incoming HTTP request wakes the service.
- **Recommendation:**
  - Deploy backend on a standard (paid) Render instance to prevent sleeping, OR accept that scheduler runs only when active.
  - Set uvicorn to `--workers 1`.
  - For future AWS migration, separate the scheduler into a dedicated Celery worker or AWS EventBridge + ECS scheduled task.

---

## 10. Database and RLS Deployment Considerations

1. **Migrations Inspection:**
   - 11 sequential SQL migrations in `backend/database/migrations/`:
     - `001_initial_schema.sql` to `011_client_profile_sync.sql`.
   - All migrations maintain strict RLS policies on tables (`clients`, `campaigns`, `leads`, `reminders`, `client_content`, `calendar_events`, `lead_notes`).
2. **Database State:**
   - All migrations are already applied to the live Supabase project. No destructive migrations are needed.
3. **Service Role Security:**
   - `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS and is used exclusively by backend admin endpoints and the background sync scheduler.
   - The key must strictly reside in Render environment secrets and NEVER be exposed to the frontend or git.

---

## 11. Security Risks Assessment

| Risk Item | Severity | Mitigation in Target Architecture |
|---|---|---|
| Exposure of Service Role Key | **Critical** | Confirmed: key is only referenced in backend; absent from frontend code. |
| Cross-Client Data Leakage | **High** | Protected by Supabase PostgreSQL RLS and server-side token validation. |
| Permissive CORS | **Medium** | Must avoid wildcard `*` with `allow_credentials=True`. Explicitly whitelist Vercel domain. |
| In-Band Secret Exposure | **Low** | Verified: `.gitignore` protects `.env`. Health check endpoint does not leak stack traces or config. |
| Render Sleep / Dropped Schedulers | **Medium** | Use paid Render instance or external ping monitor (e.g. UptimeRobot) if on free tier. |

---

## 12. Vercel Configuration Proposal

Create `frontend/vercel.json`:
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "framework": "vite",
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ]
}
```

---

## 13. Render Configuration Proposal

Render allows configuration via Dashboard or an infrastructure-as-code `render.yaml`.

### Render Web Service Specification
- **Environment:** `Python`
- **Build Command:** `pip install --upgrade pip && pip install -r backend/requirements.txt`
- **Start Command:** `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`
- **Health Check Path:** `/health`
- **Auto-Deploy:** Optional (enabled on main branch)

---

## 14. Required Code & Configuration Changes

The audit identified the following **minimal, surgical changes** required before deployment:

1. **`backend/app/core/config.py`**:
   - Add `CORS_ORIGINS: str = ""` (or list) to `Settings`.
   - Parse comma-separated origin URLs into a list.
2. **`backend/app/main.py`**:
   - Update `CORSMiddleware` to use configured origins and regex matching for Vercel preview domains (`r"https://.*\.vercel\.app"`).
3. **`frontend/vercel.json`**:
   - Create root/frontend rewrite configuration for SPA client-side routing.
4. **Environment Templates**:
   - Create `frontend/.env.example`.
   - Update `backend/.env.example` with `CORS_ORIGINS`.
   - Add root `.gitignore` to prevent repository-level accidental commits.

---

## 15. Required Manual Dashboard Configuration

### A. Supabase Dashboard
1. Go to **Authentication -> URL Configuration**.
2. Update **Site URL** to: `https://<your-vercel-app>.vercel.app`.
3. Add to **Redirect URLs**:
   - `https://<your-vercel-app>.vercel.app/**`
   - `http://localhost:5173/**`
4. Confirm Storage bucket permissions (`media`, `logos`) allow authenticated read/upload.

### B. Render Dashboard
1. Create new **Web Service** connected to repository.
2. Root Directory: `backend` (or run build from root specifying `backend/requirements.txt`).
3. Set environment variables:
   - `ENVIRONMENT=production`
   - `DEBUG=False`
   - `SUPABASE_URL=https://<id>.supabase.co`
   - `SUPABASE_KEY=<anon-key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>`
   - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
   - `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/secrets/google-service-account.json`
4. Create **Secret File**:
   - Filename: `google-service-account.json`
   - Mount Path: `/etc/secrets/google-service-account.json`
   - Contents: Paste service account credentials JSON.
5. Set Health Check path to `/health`.

### C. Vercel Dashboard
1. Import repository, set Root Directory to `frontend`.
2. Framework Preset: `Vite`.
3. Configure Environment Variables:
   - `VITE_SUPABASE_URL=https://<id>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=<anon-key>`
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
4. Deploy.

---

## 16. Deployment Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Engineering Lead
    participant Supabase as Supabase Cloud
    participant Render as Render Backend
    participant Vercel as Vercel Frontend

    Note over Admin,Supabase: Step 1: Pre-Deployment Verification
    Admin->>Supabase: Verify RLS policies and table structures
    
    Note over Admin,Render: Step 2: Backend Deployment
    Admin->>Render: Configure Service, Secrets, and Start Command
    Admin->>Render: Deploy Backend Web Service
    Render-->>Admin: Health Check GET /health returns 200 OK
    Admin->>Admin: Note production backend URL (e.g. idm-api.onrender.com)

    Note over Admin,Vercel: Step 3: Frontend Deployment
    Admin->>Vercel: Configure VITE_API_BASE_URL = Render URL
    Admin->>Vercel: Deploy Frontend SPA Bundle
    Vercel-->>Admin: Deployment complete (e.g. idm-crm.vercel.app)

    Note over Admin,Supabase: Step 4: Auth & CORS Alignment
    Admin->>Supabase: Whitelist Vercel domain in Auth Redirects
    Admin->>Render: Set CORS_ORIGINS = Vercel domain
    Admin->>Render: Trigger quick zero-downtime redeploy

    Note over Admin: Step 5: End-to-End Verification
    Admin->>Vercel: Test Login, Navigation, Client Workspace, Calendar, Sync
```

---

## 17. Rollback Strategy

1. **Frontend Rollback:**
   - Vercel maintains instant snapshot deployments. Any previous deployment can be restored in < 5 seconds with a single click ("Instant Rollback").
2. **Backend Rollback:**
   - Render maintains previous deployment commits. Rollback can be triggered from the Render dashboard deploys history.
3. **Database Safeguards:**
   - No database schema migrations are executed during this deployment. Database structure remains identical to local development.
   - Point-In-Time Recovery (PITR) or daily backups available in Supabase dashboard.

---

## 18. Final Go / No-Go Assessment

### Classification of Findings
| Issue | Severity | Status Before Action | Resolution |
|---|---|---|---|
| Backend CORS hardcoded to localhost | **CRITICAL** | **NO-GO** | Add `CORS_ORIGINS` setting to backend |
| Missing `VITE_API_BASE_URL` in production | **CRITICAL** | **NO-GO** | Supply Render URL in Vercel environment |
| SPA routing 404 on refresh | **CRITICAL** | **NO-GO** | Add `vercel.json` with SPA rewrite |
| APScheduler multi-worker race condition | **HIGH** | Caution | Enforce `--workers 1` in Render start command |
| Google Service Account path on cloud host | **HIGH** | Caution | Use Render Secret File at `/etc/secrets/...` |
| Supabase Auth redirect URLs missing | **HIGH** | Caution | Add Vercel URL to Supabase Dashboard |
| Missing root `.gitignore` & `frontend/.env.example` | **MEDIUM** | Hygiene | Add git hygiene templates |
| Render free tier idle spindown | **MEDIUM** | Informational | Recommend Starter/Standard plan |

### Overall Recommendation
**CONDITIONAL GO** — The project is architecturally sound, thoroughly tested, and ready for deployment once the 3 Critical configuration updates (CORS, SPA rewrite, and frontend API URL) and 3 High-priority dashboard settings are applied.

---
*Report prepared for IntelEra DM Portal Engineering Team.*
