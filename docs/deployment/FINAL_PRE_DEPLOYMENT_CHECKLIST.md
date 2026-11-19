# IntelEra DM Portal — Final Pre-Deployment Verification Checklist

**Status:** Completed & Audited  
**Applies to:** Frontend (Vercel), Backend (Render), Database/Auth (Supabase)  
**Execution Mode:** Verification Only — No code, database migrations, Supabase production settings, or hosting configurations were modified.

---

## 1. Executive Summary & Deployment Readiness Verdict

All critical security, routing, API resolution, secret exclusion, and build checks have **PASSED**. Two non-blocking operational recommendations have been flagged under **NEEDS ATTENTION** (explicit Python runtime version pinning on Render and removing local origins from production CORS configuration).

The application codebase is **READY FOR PRODUCTION DEPLOYMENT** once the noted dashboard environment variables are applied.

---

## 2. Detailed Verification Checklist (Checks 1 – 12)

| # | Check Item | Status | Verification Summary & Evidence |
| :---: | :--- | :---: | :--- |
| **1** | **`npm ci` Compatibility** | **PASS** | `frontend/package-lock.json` is completely synchronized with `frontend/package.json`. `npm ci --dry-run` completed with 0 errors (`up to date in 11s`). Deterministic CI builds on Vercel are guaranteed. |
| **2** | **Python Runtime Pinning** | **NEEDS ATTENTION** | No `.python-version` or `runtime.txt` file is committed in `backend/` or repo root. Render defaults to its platform Python (typically 3.11/3.12). The tested local runtime is Python 3.14. **Action:** Set `PYTHON_VERSION=3.12.8` in Render Dashboard Environment variables to guarantee an explicit, reproducible Python runtime. |
| **3** | **CORS Configuration & Security** | **PASS** | `backend/app/core/config.py` validates `CORS_ORIGINS` via pre-validator (`parse_cors_origins`). Blank strings evaluate to `[]`. Preflight tests in `backend/tests/test_config_cors.py` confirm: allowed origins receive `access-control-allow-origin` & `credentials: true`; unauthorized origins receive no CORS headers. Wildcards (`*`) with credentials and overly broad regexes are rejected. |
| **4** | **Production CORS Origin Hygiene** | **PASS** / **NEEDS ATTENTION** | Pydantic Settings parses `CORS_ORIGINS` directly from the environment. When Render sets `CORS_ORIGINS="https://<PROJECT-NAME>.vercel.app"`, development localhost origins are fully excluded. **Guidance:** In `docs/deployment/VERCEL_RENDER_DEPLOYMENT_GUIDE.md`, example tables listed `http://localhost:5173` alongside the Vercel domain; for strict production isolation, `http://localhost:5173` should be omitted on the production Render service. |
| **5** | **Centralized Frontend API URL Resolver** | **PASS** | All 6 frontend API services (`calendar`, `clientPortal`, `client`, `content`, `lead`, `sync`) import `API_BASE_URL` exclusively from `frontend/src/lib/api.ts`. In production (`import.meta.env.PROD`), missing `VITE_API_BASE_URL` throws a descriptive configuration error (`Configuration Error: VITE_API_BASE_URL is not configured...`) rather than silently falling back to localhost. Trailing slashes are stripped to eliminate duplicate slashes. |
| **6** | **Vercel SPA Routing & Caching** | **PASS** | `frontend/vercel.json` defines `{ "source": "/(.*)", "destination": "/index.html" }`. Direct deep-links and refreshes on nested routes (`/login`, `/admin/clients`, `/client/workspace`, `/client/workspace/calendar`) route to the client-side SPA. Static assets under `/assets/(.*)` are served directly with immutable 1-year cache headers (`public, max-age=31536000, immutable`). |
| **7** | **Render Working Directory & Commands** | **PASS** | With Render **Root Directory** set to `backend`: `Build Command: pip install -r requirements.txt` directly finds `backend/requirements.txt`. `Start Command: uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1` executes directly inside `backend/` where the `app` package is top-level. Host `0.0.0.0` and `$PORT` bind correctly to the container. |
| **8** | **Google Service Account Credentials** | **PASS** | `backend/app/core/config.py` defines `GOOGLE_SERVICE_ACCOUNT_FILE`. Render mounts Secret Files at `/etc/secrets/google-service-account.json`. When `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/secrets/google-service-account.json` is set, `GoogleSheetsService` accesses the path securely. No credentials are hardcoded or tracked in Git. |
| **9** | **APScheduler Lifecycle & Concurrency** | **PASS** | In `backend/app/services/scheduler_service.py`, `BackgroundScheduler` is initialized with `max_instances=1`, `coalesce=True`, and graceful exception handling in `stop_scheduler()`. Startup command specifies `--workers 1`. Concurrency is backed by database lease locks (`acquire_campaign_sync_lock` RPC, Migration 009). The single-instance requirement and Render free-tier sleep impact are documented in the guide. |
| **10** | **Secret Exposure & Git Hygiene** | **PASS** | `git ls-files` confirms no `.env` files, `.key`, `.pem`, or `service-account*.json` files are tracked. Root `.gitignore` and `backend/.gitignore` properly exclude secrets while tracking configuration. Inspection of production JS bundle `frontend/dist/assets/index-*.js` confirms 0 occurrences of `service_role`, `localhost:8000`, or JWT tokens. |
| **11** | **Supabase Auth Redirect Matching** | **PASS** | `frontend/src/features/auth/auth.service.ts` uses `${window.location.origin}/client/login` for password resets. Supabase Auth Site URL and Redirect URLs (`https://<PROJECT-NAME>.vercel.app/**`, `/login`, `/client/login`) in the deployment guide match the application's actual routing structure. |
| **12** | **Deployment Guide Accuracy** | **PASS** | `docs/deployment/VERCEL_RENDER_DEPLOYMENT_GUIDE.md` provides all 16 required sections, explicit sequencing (Supabase → Render → Vercel → CORS/Redirect sync), zero-downtime health check paths, and rollback plans. Two minor discrepancies were noted (see Section 4). |

---

## 3. Exact Test Commands & Verified Results

### A. Frontend Package Lockfile (`npm ci --dry-run`)
- **Command:** `cd frontend; npm ci --dry-run`
- **Result:** `Exited with code 0`
- **Output:**
  ```text
  up to date in 11s
  46 packages are looking for funding
  ```

### B. Frontend Automated Unit & Integration Tests (`npm test`)
- **Command:** `cd frontend; npm test`
- **Result:** `Exited with code 0`
- **Output:**
  ```text
  ✔ UNIT: getMonthDays generates correct grid length, days and Sunday tags (5.4332ms)
  ...
  ✔ INTEGRATION: clientPortalService.getClientContentItems fetches tenant-isolated items (1.1821ms)
  ✔ UNIT: Content validation rejects empty or whitespace-only title (0.7531ms)
  ✔ INTEGRATION: Create Reel via consolidated content service call (0.7083ms)
  ✔ INTEGRATION: Create Feed Post via consolidated content service call (1.3263ms)
  ✔ INTEGRATION: Edit existing Reel (modifying title and scheduled date) (1.0222ms)
  ✔ INTEGRATION: Edit existing Feed Post (updating caption and status) (0.8429ms)
  ✔ INTEGRATION: Preserves existing Instagram URL when changing production status (1.0476ms)
  ▶ API URL resolution and routing helpers
    ✔ resolves base URL without trailing slash (4.3475ms)
    ✔ buildApiUrl handles paths with leading slash (0.6297ms)
    ✔ buildApiUrl handles paths without leading slash (0.4063ms)
  ✔ API URL resolution and routing helpers (8.4922ms)
  ℹ tests 65
  ℹ suites 1
  ℹ pass 65
  ℹ fail 0
  ```

### C. Frontend Linter (`npm run lint`)
- **Command:** `cd frontend; npm run lint`
- **Result:** `Exited with code 0` (0 errors, 0 warnings)

### D. Frontend Production Build & Bundle Audit (`npm run build`)
- **Command:** `cd frontend; npm run build`
- **Result:** `Exited with code 0` (Built in 744ms)
- **Artifacts:**
  ```text
  dist/index.html                            0.74 kB │ gzip:   0.40 kB
  dist/assets/intelera-logo-D9Y4Ea2c.png    24.69 kB
  dist/assets/admin-login-bg-CNsDVa7A.jpg  604.51 kB
  dist/assets/index-CQ5U-KR3.css            78.42 kB │ gzip:  13.48 kB
  dist/assets/index-BZHyOS87.js            891.79 kB │ gzip: 233.11 kB
  ```
- **Secret & Localhost Check:**
  - `Get-ChildItem frontend/dist/assets/*.js | Select-String "localhost:8000"` → **0 matches**
  - `Get-ChildItem frontend/dist/assets/*.js | Select-String "service_role"` → **0 matches**
  - `Get-ChildItem frontend/dist/assets/*.js | Select-String "eyJhbGciOi"` → **0 matches**

### E. Backend Pytest Suite (`pytest`)
- **Command:** `cd backend; python -m pytest`
- **Result:** `Exited with code 0` (76 passed, 0 failed in 17.33s)
- **Summary:**
  ```text
  tests\test_admin_calendar.py ...........                                 [ 14%]
  tests\test_admin_clients.py ....................                         [ 40%]
  tests\test_admin_content.py ...........                                  [ 55%]
  tests\test_calendar_engine.py .........                                  [ 67%]
  tests\test_campaign_sync.py ..............                               [ 85%]
  tests\test_config_cors.py ........                                       [ 96%]
  tests\test_main.py ...                                                   [100%]
  ======================= 76 passed, 5 warnings in 17.33s =======================
  ```

### F. Git Secret & Tracking Audit
- **Command:** `git ls-files | Select-String -Pattern "service-account|\.env|\.pem|\.key|secrets"`
- **Result:**
  ```text
  backend/.env.example
  frontend/.env.example
  ```
  *(Only sanitised templates are tracked. Real credentials and local `.env` files are uncommitted.)*

---

## 4. Discrepancies Between Repository and Deployment Guide

1. **Python Version Pinning on Render:**
   - *Guide Section 4.2:* Specifies `Runtime: Python 3` generically.
   - *Repository Status:* No `.python-version` file exists.
   - *Resolution:* Add environment variable `PYTHON_VERSION=3.12.8` (or `3.11.x`) in the Render Dashboard Environment tab during setup to eliminate ambiguity.
2. **Localhost Origins in Production CORS Configuration:**
   - *Guide Section 4.5 & 6.1:* Examples show `CORS_ORIGINS=https://<PROJECT-NAME>.vercel.app,http://localhost:5173`.
   - *Repository Behavior:* `backend/app/core/config.py` allows full override.
   - *Resolution:* For a strictly hardened production environment, remove `http://localhost:5173` from Render's `CORS_ORIGINS` unless cross-environment debugging is explicitly needed.

---

## 5. Remaining Manual Actions for Live Deployment

When deployment approval is granted, perform the following dashboard steps in this sequence:

1. **Push Changes to GitHub:**
   - Commit and push working tree changes to `main`.
2. **Create Render Web Service:**
   - Set **Root Directory:** `backend`.
   - Set **Build Command:** `pip install -r requirements.txt`.
   - Set **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`.
   - Set **Health Check Path:** `/health`.
   - Mount **Secret File:** `/etc/secrets/google-service-account.json` with the Google Service Account JSON key content.
   - Add **Environment Variables:**
     - `ENVIRONMENT=production`
     - `DEBUG=False`
     - `PYTHON_VERSION=3.12.8`
     - `SUPABASE_URL=https://<YOUR-PROJECT-REF>.supabase.co`
     - `SUPABASE_PUBLISHABLE_KEY=<YOUR-SUPABASE-PUBLISHABLE-KEY>`
     - `SUPABASE_SERVICE_ROLE_KEY=<YOUR-SUPABASE-SERVICE-ROLE-KEY>`
     - `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/secrets/google-service-account.json`
     - `CORS_ORIGINS=http://localhost:5173` *(temporary placeholder before Vercel URL is assigned)*.
3. **Create Vercel Project:**
   - Set **Root Directory:** `frontend`.
   - Framework preset: `Vite`.
   - Add **Environment Variables:**
     - `VITE_SUPABASE_URL=https://<YOUR-PROJECT-REF>.supabase.co`
     - `VITE_SUPABASE_PUBLISHABLE_KEY=<YOUR-SUPABASE-PUBLISHABLE-KEY>`
     - `VITE_API_BASE_URL=https://<YOUR-BACKEND>.onrender.com`
   - Trigger deployment. Note assigned URL: `https://<PROJECT-NAME>.vercel.app`.
4. **Synchronize Production Origins:**
   - Update Render `CORS_ORIGINS` to `https://<PROJECT-NAME>.vercel.app`.
   - Update Supabase Auth Redirect URLs to include `https://<PROJECT-NAME>.vercel.app/**`.
5. **Run Verification Protocol:**
   - Execute the 8-point checklist in `docs/deployment/VERCEL_RENDER_DEPLOYMENT_GUIDE.md#8-post-deployment-verification-checklist`.

---

## 6. Confirmation

> **VERIFICATION STATEMENT:**  
> This evaluation was performed without executing deployments, changing production settings, running migrations, or modifying database records. The repository configuration is verified, fully tested, and ready for deployment.
