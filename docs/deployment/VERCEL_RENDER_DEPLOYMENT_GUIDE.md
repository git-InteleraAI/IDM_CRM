> [!CAUTION]
> **OBSOLETE DEPLOYMENT GUIDE:** Vercel and Render deployment has been retired. Use [`AWS_EC2_DEPLOYMENT_GUIDE.md`](AWS_EC2_DEPLOYMENT_GUIDE.md) for all production deployments on AWS EC2 with Docker Compose, Nginx, Certbot, and GitHub Actions.

# IntelEra DM Portal — Vercel & Render Production Deployment Guide

**Status:** Approved Deployment Architecture & Execution Runbook  
**Applies to:** Frontend (Vercel), Backend API (Render), Database & Auth (Supabase)  
**Audience:** DevOps engineers, backend/frontend maintainers, release managers  

---

## 1. Overview & Architecture Summary

IntelEra DM Portal is structured as a decoupled full-stack web application:

| Component | Target Platform | Runtime / Framework | Configuration / Routing |
| :--- | :--- | :--- | :--- |
| **Frontend** | **Vercel** | React 19 + Vite 8 SPA | `frontend/vercel.json` SPA fallback rewrites |
| **Backend API** | **Render** | Python 3.12+ FastAPI + Uvicorn | Single worker, APScheduler, configurable CORS |
| **Database & Auth** | **Supabase** | Managed PostgreSQL + GoTrue Auth | Row Level Security (RLS), Storage buckets |
| **Secrets & Keys** | **Render Secret Files** | Google Service Account JSON | `/etc/secrets/google-service-account.json` |

---

## 2. Prerequisites & Pre-flight Checklist

Before initiating deployment in the hosting dashboards, verify the following:

- [ ] **GitHub Repository:** Code and configurations pushed to the approved branch (e.g. `main`).
- [ ] **Supabase Project:** Active instance with migrations up through `011_content_items.sql` applied.
- [ ] **Google Service Account:** Valid Google Cloud service account JSON key with read access to campaign Google Sheets.
- [ ] **Vercel Account:** Permission to create projects and configure environment variables.
- [ ] **Render Account:** Permission to create Web Services and attach Secret Files.

---

## 3. Deployment Sequencing (Strict Execution Order)

Deploying in the correct order prevents CORS rejections and broken authentication callbacks:

```mermaid
flowchart TD
    Step1["1. Verify Supabase Schema & Auth Settings"] --> Step2["2. Deploy Backend on Render"]
    Step2 --> Step3["3. Verify Backend Health Endpoint"]
    Step3 --> Step4["4. Deploy Frontend on Vercel with Render URL"]
    Step4 --> Step5["5. Update Render CORS with Vercel Domain"]
    Step5 --> Step6["6. Update Supabase Auth Redirects with Vercel Domain"]
    Step6 --> Step7["7. Run End-to-End Verification Checklist"]
```

---

## 4. Backend Deployment on Render

### Step 4.1: Create Render Web Service
1. Log in to your **Render Dashboard** (`https://dashboard.render.com`).
2. Click **New +** → **Web Service**.
3. Connect your GitHub repository (`IDM_CRM` or your repository name).

### Step 4.2: Web Service Configuration
Set the following service parameters:

| Field | Configuration Value | Notes |
| :--- | :--- | :--- |
| **Name** | `intelera-dm-backend` *(or chosen service name)* | Determines your `*.onrender.com` subdomain |
| **Region** | Choose closest region (e.g. `Frankfurt`, `Oregon`, `Singapore`) | Keep close to Supabase DB region |
| **Branch** | `main` | Production branch |
| **Root Directory** | `backend` | **CRITICAL:** Restricts build context to `backend/` |
| **Runtime** | `Python 3` | Native Python runtime |
| **Build Command** | `pip install -r requirements.txt` | Installs dependencies from `backend/requirements.txt` |
| **Start Command** | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1` | Standard production startup |
| **Instance Type** | Starter or Standard (or Free for staging) | See section on APScheduler lifecycle below |

### Step 4.3: Health Check Path
In **Advanced Settings** → **Health Check Path**:
- Set path to: `/health`
Render periodically requests `GET /health` to verify container readiness before directing traffic.

### Step 4.4: Add Google Service Account Secret File
1. In the Web Service configuration, navigate to the **Secret Files** section.
2. Click **Add Secret File**.
3. **Filename:** `google-service-account.json`
4. **Mount Path:** `/etc/secrets/google-service-account.json`
5. **Contents:** Paste the complete JSON content of your Google Cloud Service Account key file.
6. Click **Save**.

### Step 4.5: Configure Backend Environment Variables
Under the **Environment** tab of your Render Web Service, add the following variables:

| Variable Name | Sample / Format | Description |
| :--- | :--- | :--- |
| `ENVIRONMENT` | `production` | Enables production mode |
| `DEBUG` | `False` | Disables FastAPI debug mode |
| `APP_NAME` | `Intelera DM Portal API` | Application identifier |
| `APP_VERSION` | `1.0.0` | Application version |
| `SUPABASE_URL` | `https://<YOUR-PROJECT-REF>.supabase.co` | Found in Supabase API settings |
| `SUPABASE_PUBLISHABLE_KEY` | `<YOUR-SUPABASE-PUBLISHABLE-KEY>` | Anon/Public key |
| `SUPABASE_SERVICE_ROLE_KEY` | `<YOUR-SUPABASE-SERVICE-ROLE-KEY>` | Administrative key (keep secure) |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | `/etc/secrets/google-service-account.json` | Path to mounted secret file |
| `CORS_ORIGINS` | `https://<YOUR-APP>.vercel.app,http://localhost:5173` | Allowed origin domains (comma-separated) |
| `CORS_ORIGIN_REGEX` | *(optional, leave blank for production)* | Optional preview regex |

> [!WARNING]
> During the initial Render deployment before Vercel is set up, set `CORS_ORIGINS` to `http://localhost:5173`. Once the Vercel production domain is allocated, append it immediately.

### Step 4.6: Deploy & Verify Backend
1. Click **Create Web Service** (or **Manual Deploy** → **Deploy latest commit**).
2. Monitor build logs until: `Application startup complete.`
3. Verify via browser or curl:
   ```bash
   curl -I https://<YOUR-BACKEND>.onrender.com/health
   # Expected: HTTP/2 200 {"status":"healthy","application":"Intelera DM Portal API"}
   ```

---

## 5. Frontend Deployment on Vercel

### Step 5.1: Create Vercel Project
1. Log in to your **Vercel Dashboard** (`https://vercel.com`).
2. Click **Add New…** → **Project**.
3. Select your GitHub repository and click **Import**.

### Step 5.2: Project & Build Settings
Under **Project Settings**:

| Setting | Value | Notes |
| :--- | :--- | :--- |
| **Framework Preset** | `Vite` | Auto-detected |
| **Root Directory** | `frontend` | **CRITICAL:** Click Edit and select `frontend` |
| **Build Command** | `npm run build` | Runs `tsc -b && vite build` |
| **Output Directory** | `dist` | Default Vite output directory |
| **Install Command** | `npm install` | Uses `package-lock.json` |

### Step 5.3: Configure Frontend Environment Variables
In the **Environment Variables** section of the Vercel project, add:

| Variable Name | Environment | Value |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Production, Preview, Development | `https://<YOUR-PROJECT-REF>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Production, Preview, Development | `<YOUR-SUPABASE-PUBLISHABLE-KEY>` |
| `VITE_API_BASE_URL` | Production, Preview | `https://<YOUR-BACKEND>.onrender.com` |

> [!CAUTION]
> **Security Rule:** NEVER add `SUPABASE_SERVICE_ROLE_KEY` to Vercel environment variables. Vite variables prefixed with `VITE_` are compiled into publicly accessible browser JavaScript.

### Step 5.4: Deploy Frontend
1. Click **Deploy**.
2. Wait for the build and deployment check to complete.
3. Note your assigned Vercel production URL: `https://<PROJECT-NAME>.vercel.app` (or custom domain).

---

## 6. Post-Deployment Origin & Auth Synchronization

After both services are deployed, synchronize domains across both platforms:

### 6.1 Update Render CORS Origins
1. Go to **Render Dashboard** → Your Web Service → **Environment**.
2. Update `CORS_ORIGINS` to include your exact Vercel production domain:
   ```env
   CORS_ORIGINS=https://<PROJECT-NAME>.vercel.app,http://localhost:5173
   ```
3. Save changes. Render will automatically trigger a zero-downtime redeploy.

### 6.2 Update Supabase Authentication URL Configuration
1. Log in to your **Supabase Dashboard** (`https://supabase.com/dashboard`).
2. Navigate to **Authentication** → **URL Configuration**.
3. **Site URL:**
   Set to: `https://<PROJECT-NAME>.vercel.app`
4. **Redirect URLs:**
   Add:
   - `https://<PROJECT-NAME>.vercel.app/**`
   - `https://<PROJECT-NAME>.vercel.app/login`
   - `https://<PROJECT-NAME>.vercel.app/client/login`
   - `http://localhost:5173/**` *(preserve local development)*
5. Click **Save**.

---

## 7. Critical Operational Considerations

### 7.1 APScheduler Lifecycle & Render Instances
- **Single Instance & Worker:** The backend runs APScheduler in-process. You MUST run exactly **one** Uvicorn worker (`--workers 1`) and **one** Render instance to prevent multiple instances from polling concurrently.
- **Database Locks:** Campaign syncs acquire row-level lease locks via Supabase RPC `acquire_campaign_sync_lock` (Migration 009). Even if a manual sync and automatic sync overlap, only one holds the execution lease.
- **Render Free Tier Sleeping:** On Render Free Tier instances, the container spins down after 15 minutes of inactivity. When asleep, in-memory APScheduler timers do not execute. To ensure continuous 24/7 background syncs:
  - Upgrade to Render Starter ($7/mo), or
  - Setup an external cron monitor (e.g. UptimeRobot or Cron-job.org) pinging `https://<YOUR-BACKEND>.onrender.com/health` every 5-10 minutes.

### 7.2 SPA Fallback & Direct URL Access
- `frontend/vercel.json` provides rewrite rules routing all non-file requests to `/index.html`.
- This ensures deep paths such as `/login`, `/admin/clients`, `/client/workspace`, and nested client tabs load correctly on page refresh rather than returning HTTP 404.

---

## 8. Post-Deployment Verification Checklist

Execute these checks after completing configuration:

| # | Check | Procedure | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Backend Health** | Open `https://<YOUR-BACKEND>.onrender.com/health` | HTTP 200 `{"status":"healthy","application":"Intelera DM Portal API"}` | [ ] |
| 2 | **CORS Preflight** | Send OPTIONS request with Origin header from terminal | `Access-Control-Allow-Origin: https://<PROJECT-NAME>.vercel.app` | [ ] |
| 3 | **Frontend Load** | Visit `https://<PROJECT-NAME>.vercel.app` in incognito browser | Login page loads cleanly with branding and styles | [ ] |
| 4 | **SPA Deep Linking** | Refresh directly on `https://<PROJECT-NAME>.vercel.app/admin` | Page reloads without 404 or white screen | [ ] |
| 5 | **Admin Auth** | Sign in as Admin user | Successfully redirects to Admin Dashboard | [ ] |
| 6 | **Client Auth** | Sign in as Client user via Client Login | Successfully lands on Client Workspace | [ ] |
| 7 | **Google Sheets Sync** | In Admin Campaigns, trigger "Sync Now" on an active campaign | Sync succeeds and created/updated counts increment | [ ] |
| 8 | **Static Asset Cache** | Check Network tab for logo and stylesheet assets | `cache-control: public, max-age=31536000, immutable` | [ ] |

---

## 9. Rollback & Recovery Plan

### 9.1 Frontend Rollback (Vercel)
Vercel keeps immutable deployment builds:
1. In **Vercel Dashboard** → Project → **Deployments**.
2. Find the previous healthy deployment.
3. Click the three dots `...` → **Instant Rollback** (or **Promote to Production**).
4. Traffic routes to the previous build within seconds.

### 9.2 Backend Rollback (Render)
1. In **Render Dashboard** → Web Service → **Events**.
2. Find the previous successful deploy commit.
3. Click **Rollback to this deploy**.
4. Render immediately switches traffic back to the previous container image.

---

## 10. Troubleshooting Common Deployment Issues

### Issue A: `CORS policy: No 'Access-Control-Allow-Origin' header is present`
- **Cause:** The Vercel domain in the browser does not exactly match any origin in Render's `CORS_ORIGINS`.
- **Fix:** In Render Dashboard → Environment, inspect `CORS_ORIGINS`. Check for missing protocol (`https://`), trailing slashes, or typos. Example correct format: `https://intelera-crm.vercel.app`.

### Issue B: 404 Not Found on Page Refresh on Vercel
- **Cause:** `frontend/vercel.json` is missing or the Vercel Root Directory is set incorrectly.
- **Fix:** Confirm `frontend/vercel.json` exists in Git with the SPA rewrite rule `source: "/(.*)", destination: "/index.html"`, and verify that the Vercel Project Root Directory is set to `frontend`.

### Issue C: Backend Fails Startup with `Google service-account JSON file was not found`
- **Cause:** The secret file is not mounted or `GOOGLE_SERVICE_ACCOUNT_FILE` path is wrong.
- **Fix:** Confirm the secret file is created in Render with Mount Path `/etc/secrets/google-service-account.json` and `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/secrets/google-service-account.json` is set in Render Environment variables.

### Issue D: Client Redirected to `localhost:8000` from Production Vercel
- **Cause:** `VITE_API_BASE_URL` was omitted in Vercel project environment variables during build.
- **Fix:** Add `VITE_API_BASE_URL=https://<YOUR-BACKEND>.onrender.com` in Vercel Environment Variables and trigger a **Redeploy** with "Clear build cache" checked.
