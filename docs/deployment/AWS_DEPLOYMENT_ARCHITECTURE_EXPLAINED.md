# IntelEra DM Portal — AWS Deployment Architecture Explained

This guide explains in plain, practical language how the IntelEra DM Portal works in production on AWS EC2.

---

## Simple Architecture Diagram

```mermaid
flowchart TB
    Browser["1. User opens<br/>https://crm.inteleraai.com"] --> Nginx["2. Nginx (Front Door)<br/>Ports 80 & 443"]
    Nginx -->|"Page request (/)"| Frontend["3a. Frontend Container<br/>React + Vite App"]
    Nginx -->|"API request (/api/...)"| Backend["3b. Backend Container<br/>FastAPI + Scheduler"]
    Nginx -->|"Deploy signal (/webhook/deploy)"| Webhook["3c. Webhook Container<br/>Signature Checker"]

    Backend -->|"Reads/Writes CRM Data"| Supabase["4. Supabase<br/>Database + Auth + Storage"]
    Backend -->|"Syncs Leads"| GSheets["5. Google Sheets API"]
    Frontend -->|"Login & Session"| Supabase
```

---

## CI/CD Automatic Deployment Sequence

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant GH as GitHub Actions
    participant GHCR as GitHub Container Registry
    participant Nginx as EC2 Nginx (HTTPS)
    participant Hook as EC2 Webhook
    participant EC2 as Docker Compose on EC2

    Dev->>GH: git push origin main
    GH->>GH: Run pytest, npm test, lint, build
    GH->>GHCR: Push frontend:<sha> & backend:<sha>
    GH->>Nginx: POST /webhook/deploy (HMAC-SHA256 signed)
    Nginx->>Hook: Forward over internal network
    Hook->>Hook: Verify signature, repo, branch, SHA
    Hook->>EC2: Run scripts/deploy.sh <sha>
    EC2->>GHCR: Pull exact <sha> images
    EC2->>EC2: Update frontend & backend containers
    EC2->>EC2: Check /health (rollback if unhealthy)
```

---

## Component Responsibilities

| Component | Plain-English Responsibility | Runs On |
|---|---|---|
| **Nginx** | The single "front door" on EC2. Handles HTTPS encryption and sends traffic to the right internal container. | EC2 (Docker) |
| **Frontend Container** | Serves the compiled React/Vite website (`HTML`, `CSS`, `JS`). | EC2 (Docker) |
| **Backend Container** | Runs FastAPI for API requests and APScheduler (1 worker) for automatic Google Sheets lead syncing. | EC2 (Docker) |
| **Certbot (`certbot:v3.2.0`)** | Invoked on-demand by `idm-certbot-renew.timer` twice daily; reloads Nginx only when a certificate actually renews. | EC2 (Docker, on-demand) |
| **Webhook Handler (`idm-webhook.service`)** | Host-side `systemd` service running as unprivileged `idm-deploy`: verifies HMAC-SHA256, checks SQLite replay store, and runs `deploy.sh` via restricted `sudo`. | EC2 (Host `systemd`) |
| **Supabase** | Stores all users, clients, campaigns, leads, reminders, and logo files. | Managed Cloud |
| **Google Sheets** | Source spreadsheets where new marketing leads arrive. | Google Cloud |
| **GitHub Actions + GHCR** | Tests code, builds Docker images in the cloud, and stores them ready for EC2 to download. | GitHub Cloud |

---

## How Everything Works (Step by Step)

1. **What happens when a user opens `crm.inteleraai.com`:**  
   DNS translates `crm.inteleraai.com` to `3.106.131.212` (EC2). Nginx answers on HTTPS port `443` using the Let's Encrypt certificate and serves the React app from the `frontend` container.
2. **How Nginx routes frontend and API requests:**  
   Requests starting with `/api/` or `/health` go to `backend:8000`. Requests to `/webhook/deploy` go to `webhook:9000`. Everything else goes to `frontend:8080`, which returns `index.html` for React Router pages.
3. **How frontend communicates with FastAPI:**  
   Because the frontend is built with `VITE_API_BASE_URL=/api`, it calls same-origin URLs like `https://crm.inteleraai.com/api/admin/clients/...` — avoiding cross-domain CORS issues.
4. **How FastAPI communicates with Supabase:**  
   FastAPI uses the server-side `SUPABASE_SERVICE_ROLE_KEY` (stored only in `backend/.env.prod`) to verify user JWT tokens and read/write PostgreSQL data securely.
5. **How Google Sheets synchronization works:**  
   Every 60 seconds, APScheduler inside the single `backend` worker checks which active campaigns are due, reads their Google Sheet using `google-service-account.json`, and upserts leads into Supabase while acquiring a database lock so duplicate runs never collide.
6. **What happens when a developer pushes code to GitHub (`main`):**  
   GitHub Actions runs all backend tests and frontend lint/tests/build. If anything fails, deployment stops immediately.
7. **How Docker images are built and stored:**  
   GitHub Actions builds `linux/amd64` images on GitHub's servers (saving EC2's 2 GB RAM) and pushes them to GHCR tagged with the exact 40-character Git commit SHA.
8. **How the webhook securely triggers deployment:**  
   GitHub Actions signs the JSON payload with `EC2_WEBHOOK_SECRET` (HMAC-SHA256). Nginx forwards `/webhook/deploy` to the host-side `idm-webhook.service` (`idm-deploy` user, `ProtectSystem=strict` with `ReadWritePaths` restricted to `/var/lib/idm-webhook`, `/var/lock`, `/opt/idm_crm/.env`, and `/opt/idm_crm/.deploy_state`), which verifies the signature against raw request bytes, checks a persistent SQLite replay store (`/var/lib/idm-webhook/replay.db`), confirms `repository`, `refs/heads/main`, and 40-char SHA, skips if already deployed (idempotency), and runs `sudo -n /opt/idm_crm/scripts/deploy.sh <sha>` via restricted `sudoers` (root-owned scripts, shared host lock `/var/lock/idm_crm_deploy.lock`).
9. **How Docker Compose replaces running containers:**  
   `deploy.sh` updates `IMAGE_TAG=<sha>` directly inside `/opt/idm_crm/.env` (preserving all other variables), pulls the new `<sha>` images, and runs `docker compose up -d --no-deps frontend backend` without touching SSL certificate volumes.
10. **How health checks detect failure:**  
    `deploy.sh` checks that `nginx` is running, `frontend` and `backend` Docker healthchecks are `healthy`, `/health` returns `200`, `/` returns `200`, and `/api/` reaches FastAPI. If any check fails, it triggers automatic rollback.
11. **How rollback works:**  
    Before updating, `deploy.sh` saves `PREV_SHA` from `.deploy_state`. If any health check fails, `deploy.sh` restores `IMAGE_TAG=$PREV_SHA` in `/opt/idm_crm/.env` and restarts the previous containers.
12. **How SSL certificates are renewed:**  
    `idm-certbot-renew.timer` runs `scripts/renew-certs.sh` twice daily (persisting across EC2 restarts). Certbot renews certificates via `/var/www/certbot` and reloads Nginx **only** when a certificate actually changed.
13. **What happens if EC2 restarts:**  
    `nginx`, `frontend`, and `backend` use `restart: unless-stopped` and read the exact `IMAGE_TAG` persisted in `/opt/idm_crm/.env`, while `systemd` restarts `idm-webhook.service` and `idm-certbot-renew.timer` automatically.
14. **What happens if the backend container crashes:**  
    Docker automatically restarts the `backend` container (`restart: unless-stopped`), and the FastAPI lifespan restarts APScheduler cleanly.
15. **EC2 vs. Externally Managed Services:**  
    EC2 runs the web app, API, scheduler, Nginx, Certbot, and webhook. **Supabase** (database, auth, file storage) and **Google Sheets** remain externally managed.

---

## Real-World Example: Push to Automatic Deployment

1. You fix a bug and run `git push origin main` (commit `a1b2c3...`).
2. GitHub Actions runs `pytest` (all pass) and `npm run build` (succeeds).
3. GitHub Actions pushes `idm_crm-frontend:a1b2c3...` and `idm_crm-backend:a1b2c3...` to GHCR.
4. GitHub Actions sends a signed `POST https://crm.inteleraai.com/webhook/deploy`.
5. EC2 verifies the signature, pulls `a1b2c3...`, updates the containers, confirms `/health` returns `200 OK`, and records `CURRENT_SHA=a1b2c3...` in `.deploy_state`.

---

## Glossary of Terms

- **Container:** A lightweight, isolated package containing an app and everything it needs to run.
- **Docker Image:** The read-only blueprint used to create a container.
- **Docker Compose:** A tool that starts and connects multiple containers using one YAML file (`docker-compose.prod.yml`).
- **Reverse Proxy (Nginx):** A server that receives all public requests and forwards them to internal services.
- **TLS / SSL (Certbot):** Encryption that turns `http://` into `https://` with a trusted browser padlock.
- **GHCR:** GitHub Container Registry, where built Docker images are stored.
- **HMAC-SHA256:** A cryptographic signature proving a webhook request genuinely came from your GitHub Actions workflow.
- **Commit SHA:** The unique 40-character ID of a Git commit, used as an immutable image tag so deployments are 100% reproducible.
