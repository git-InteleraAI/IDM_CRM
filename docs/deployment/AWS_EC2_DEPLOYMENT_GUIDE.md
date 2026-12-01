# IntelEra DM Portal — AWS EC2 Production Deployment Guide

**Target Environment:** AWS EC2 (Ubuntu 24.04, `t3.small`, 2 GB RAM, 25 GB disk, Public IP `3.106.131.212`)  
**Production Domain:** `https://crm.inteleraai.com`  
**Repository:** `https://github.com/git-InteleraAI/IDM_CRM.git` (`main` branch)

---

## A. Architecture Overview

| Component | Role |
|---|---|
| **AWS EC2 (`t3.small`)** | Virtual Linux server hosting all application containers on `3.106.131.212`. |
| **Docker** | Packages Frontend, Backend, Nginx, Certbot, and Webhook into isolated, reproducible containers. |
| **Docker Compose** | Orchestrates the `nginx`, `frontend`, and `backend` containers (plus on-demand `certbot`) on an internal private network (`idm_internal`) with health checks, log rotation, and restart policies. |
| **Nginx** | Public reverse proxy on ports `80` and `443`: terminates HTTPS, routes `/api/` and `/health` to FastAPI, `/webhook/deploy` to the host-side `idm-webhook` service, and `/` to the React SPA. |
| **Certbot (Let's Encrypt)** | Pinned `certbot/certbot:v3.2.0` container invoked by `idm-certbot-renew.timer` to issue and renew TLS/SSL certificates, reloading Nginx only when a certificate changes. |
| **GitHub Actions** | Runs backend `pytest`, frontend `npm test`, `npm run lint`, and `npm run build` on every push to `main`, then builds & pushes Docker images. |
| **GHCR (GitHub Container Registry)** | Stores immutable Docker images tagged with the exact 40-character Git commit SHA. |
| **Webhook Handler (`idm-webhook.service`)** | Host-side `systemd` service running as unprivileged user `idm-deploy`: verifies HMAC-SHA256 signatures, enforces SQLite replay protection, and triggers `sudo -n /opt/idm_crm/scripts/deploy.sh <sha>`. No container ever mounts `/var/run/docker.sock`. |
| **Supabase (Managed)** | Existing external PostgreSQL database, Auth, and Storage (`client-logos` bucket). Not hosted on EC2. |
| **Google Sheets API (Managed)** | External lead source read by the backend scheduler and manual sync endpoints. |

```mermaid
flowchart LR
    User["User Browser<br/>https://crm.inteleraai.com"] -->|"HTTPS 443"| Nginx["Nginx Reverse Proxy<br/>(Ports 80 & 443)"]
    GitHub["GitHub Actions<br/>(CI/CD Pipeline)"] -->|"Push Images"| GHCR["GitHub Container Registry<br/>(ghcr.io)"]
    GitHub -->|"Signed POST /webhook/deploy"| Nginx

    subgraph EC2["AWS EC2 (3.106.131.212)"]
        subgraph Docker["Docker Internal Network: idm_internal"]
            Nginx -->|"/"| Frontend["Frontend Container<br/>(React + Vite Static, :8080)"]
            Nginx -->|"/api/* & /health"| Backend["Backend Container<br/>(FastAPI + APScheduler, :8000, 1 Worker)"]
            Certbot["Certbot Container<br/>(On-demand via systemd timer)"] -.->|"Shared Cert Volumes"| Nginx
        end
        Nginx -->|"/webhook/deploy (host.docker.internal)"| Webhook["Host systemd: idm-webhook.service<br/>(Unprivileged idm-deploy, :9000)"]
        Webhook -->|"restricted sudo deploy.sh"| GHCR
    end

    Backend -->|"HTTPS / Service Role"| Supabase["Existing Supabase<br/>(PostgreSQL + Auth + Storage)"]
    Backend -->|"HTTPS / Service Account"| GSheets["Google Sheets API"]
    Frontend -->|"HTTPS / Publishable Key"| Supabase
```

---

## B. EC2 Prerequisites & Security Group

- **Instance:** Ubuntu 24.04 LTS, `t3.small` (2 vCPU, 2 GB RAM), 25 GB gp3 EBS volume.
- **Public IP:** `3.106.131.212` (Elastic IP recommended so it never changes across stops/starts).

Configure your **AWS EC2 Security Group** inbound rules strictly as follows:

| Rule | Protocol / Port | Source | Purpose |
|---|---|---|---|
| **SSH** | TCP `22` | **Your Admin Public IP (`x.x.x.x/32`)** | Secure server administration only. Never open `0.0.0.0/0`. |
| **HTTP** | TCP `80` | `0.0.0.0/0` | Let's Encrypt ACME challenge + automatic redirect to HTTPS. |
| **HTTPS** | TCP `443` | `0.0.0.0/0` | All production web, API, and webhook traffic. |

> [!IMPORTANT]
> **Do NOT open** ports `8000` (FastAPI), `8080` (Frontend), or `9000` (Webhook) in the EC2 Security Group. Only Nginx exposes `80` and `443`.

---

## C. Domain Configuration (DNS)

In your DNS provider for `inteleraai.com`, create an **A record**:

- **Type:** `A`
- **Host / Name:** `crm` (resolves to `crm.inteleraai.com`)
- **Value / Points to:** `3.106.131.212`
- **TTL:** `300` seconds (5 minutes)

Verify DNS propagation before issuing SSL certificates:
```bash
dig +short crm.inteleraai.com
# Expected output: 3.106.131.212
```

---

## D. Initial Server Setup (Ubuntu 24.04)

1. **Connect via SSH:**
   ```bash
   ssh -i /path/to/your-key.pem ubuntu@3.106.131.212
   ```

2. **Update Ubuntu packages:**
   ```bash
   sudo apt-get update && sudo apt-get upgrade -y
   sudo apt-get install -y ca-certificates curl gnupg git jq
   ```

3. **Install Docker Engine and Docker Compose plugin (official Docker repository):**
   ```bash
   sudo install -m 0755 -d /etc/apt/keyrings
   curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
   sudo chmod a+r /etc/apt/keyrings/docker.gpg

   echo \
     "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
     $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
     sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

   sudo apt-get update
   sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```

4. **Allow your user to run Docker & verify installation:**
   ```bash
   sudo usermod -aG docker "$USER"
   newgrp docker
   docker --version
   docker compose version
   ```

5. **Create the deployment directory, dedicated webhook user, and clone the repository:**
   ```bash
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin idm-deploy
   sudo mkdir -p /opt/idm_crm /var/lib/idm-webhook
   sudo chown -R "$USER":"$USER" /opt/idm_crm
   sudo chown -R idm-deploy:idm-deploy /var/lib/idm-webhook
   git clone https://github.com/git-InteleraAI/IDM_CRM.git /opt/idm_crm
   cd /opt/idm_crm

   # Lock down script and webhook ownership so idm-deploy cannot modify them
   sudo chown -R root:root /opt/idm_crm/scripts /opt/idm_crm/deploy/webhook
   sudo chmod 755 /opt/idm_crm/scripts /opt/idm_crm/deploy/webhook
   sudo chmod 755 /opt/idm_crm/scripts/deploy.sh /opt/idm_crm/scripts/init-letsencrypt.sh /opt/idm_crm/scripts/renew-certs.sh
   sudo chmod 644 /opt/idm_crm/deploy/webhook/server.py
   sudo touch /opt/idm_crm/.deploy_state
   sudo chown root:root /opt/idm_crm/.deploy_state
   sudo chmod 644 /opt/idm_crm/.deploy_state

   # Install restricted sudoers rule and systemd units
   sudo cp deploy/sudoers/idm-deploy /etc/sudoers.d/idm-deploy
   sudo chmod 440 /etc/sudoers.d/idm-deploy
   sudo visudo -cf /etc/sudoers.d/idm-deploy
   sudo cp deploy/systemd/idm-webhook.service /etc/systemd/system/
   sudo cp deploy/systemd/idm-certbot-renew.service /etc/systemd/system/
   sudo cp deploy/systemd/idm-certbot-renew.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   ```

6. **Authenticate with GitHub Container Registry (GHCR):**
   Create a GitHub Personal Access Token (classic) with `read:packages` scope, then log in:
   ```bash
   echo "YOUR_GHCR_READ_TOKEN" | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
   ```

---

## E. Application & GitHub Secrets Configuration

### 1. On EC2 (`/opt/idm_crm`)
Create the root Compose environment file from the template:
```bash
cp /opt/idm_crm/.env.prod.example /opt/idm_crm/.env
nano /opt/idm_crm/.env
```
Set a strong random `WEBHOOK_SECRET` (generate one with `openssl rand -hex 32`).

Create the backend production environment file:
```bash
cp /opt/idm_crm/backend/.env.prod.example /opt/idm_crm/backend/.env.prod
nano /opt/idm_crm/backend/.env.prod
```
Fill in `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and verify `ENVIRONMENT=production`, `DEBUG=False`, `CORS_ORIGINS=https://crm.inteleraai.com`, and `GOOGLE_SERVICE_ACCOUNT_FILE=/app/secrets/google-service-account.json`.

Place the Google service-account JSON on EC2 (never commit it to Git):
```bash
mkdir -p /opt/idm_crm/backend/secrets
# Upload from your local machine using scp:
# scp -i /path/to/key.pem backend/secrets/google-service-account.json ubuntu@3.106.131.212:/opt/idm_crm/backend/secrets/
sudo chown root:root /opt/idm_crm/.env /opt/idm_crm/backend/.env.prod /opt/idm_crm/backend/secrets/google-service-account.json
sudo chmod 600 /opt/idm_crm/backend/secrets/google-service-account.json /opt/idm_crm/backend/.env.prod /opt/idm_crm/.env
```

### 2. In GitHub Repository Settings → Secrets and variables → Actions
Add these **Repository Secrets**:
- `VITE_SUPABASE_URL` — your Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — your Supabase browser-safe publishable/anon key (never the service-role key)
- `EC2_WEBHOOK_URL` — `https://crm.inteleraai.com/webhook/deploy`
- `EC2_WEBHOOK_SECRET` — the exact same `WEBHOOK_SECRET` placed in `/opt/idm_crm/.env`

---

## F. Initial Deployment & G. SSL Configuration

1. **Pull the initial images** (after your first `main` CI run pushes them to GHCR, or build locally once):
   ```bash
   cd /opt/idm_crm
   docker compose -f docker-compose.prod.yml pull frontend backend
   ```
2. **Issue the initial Let's Encrypt SSL certificate** (uses `nginx/bootstrap-http.conf` on port 80 so HTTP works before certs exist, then switches to HTTPS):
   ```bash
   CERTBOT_EMAIL=admin@inteleraai.com ./scripts/init-letsencrypt.sh
   ```
3. **Start production containers and host systemd services:**
   ```bash
   docker compose -f docker-compose.prod.yml up -d
   docker compose -f docker-compose.prod.yml ps
   sudo systemctl enable --now idm-webhook.service
   sudo systemctl enable --now idm-certbot-renew.timer
   sudo systemctl status idm-webhook.service
   ```
4. **Automatic SSL Renewal & Nginx Reload:**
   - `idm-certbot-renew.timer` runs `scripts/renew-certs.sh` twice daily (and persists across EC2 reboots).
   - `renew-certs.sh` runs `certbot renew --webroot -w /var/www/certbot --quiet` and reloads Nginx **only** when a certificate was actually renewed.
   - Test renewal safely (dry-run):
     ```bash
     docker compose -f /opt/idm_crm/docker-compose.prod.yml --profile certbot run --rm certbot renew --dry-run
     ```

---

## H. CI/CD Flow

1. Developer pushes code to `main`.
2. GitHub Actions (`test` job) runs `pytest` (backend), `npm test`, `npm run lint`, and `npm run build` (frontend).
3. If all checks pass, `build-and-deploy` builds `linux/amd64` Docker images for `frontend` and `backend` and pushes them to GHCR tagged with `${{ github.sha }}`.
4. GitHub Actions sends an HMAC-SHA256 signed `POST` to `https://crm.inteleraai.com/webhook/deploy`.
5. EC2 `webhook` verifies the signature, repository, `refs/heads/main`, and 40-char SHA, acquires a lock, and runs `scripts/deploy.sh <sha>`.
6. `deploy.sh` pulls the exact SHA images, validates Compose config, recreates `frontend` & `backend`, checks `/health`, and rolls back automatically if `/health` fails.

---

## I. Manual Deployment & J. Rollback

**Manual Deployment of a specific commit SHA:**
```bash
cd /opt/idm_crm
./scripts/deploy.sh <40-char-commit-sha>
```

**Manual Rollback to the previous commit SHA:**
```bash
cat /opt/idm_crm/.deploy_state
# Copy PREVIOUS_SHA and run:
./scripts/deploy.sh <PREVIOUS_SHA>
```

---

## K. Logs & Troubleshooting

```bash
cd /opt/idm_crm

# Container status & health
docker compose -f docker-compose.prod.yml ps
docker inspect --format='{{.Name}} -> {{.State.Health.Status}}' $(docker compose -f docker-compose.prod.yml ps -q)

# View logs
docker compose -f docker-compose.prod.yml logs -f --tail=100
docker compose -f docker-compose.prod.yml logs -f --tail=100 backend
docker compose -f docker-compose.prod.yml logs -f --tail=100 frontend
docker compose -f docker-compose.prod.yml logs -f --tail=100 nginx
sudo journalctl -u idm-webhook.service -n 100 -f
sudo journalctl -u idm-certbot-renew.service -n 100

# Validate Nginx configuration
docker compose -f docker-compose.prod.yml exec nginx nginx -t

# System disk and memory usage (t3.small has 2 GB RAM, 25 GB disk)
free -h
df -h
docker system df
```

---

## L. Backup & Recovery

- **Managed by Supabase (no EC2 backup needed):** PostgreSQL tables, lead data, client accounts, Auth users, and `client-logos` storage files.
- **Back up from EC2 (`/opt/idm_crm`):**
  - `/opt/idm_crm/.env`
  - `/opt/idm_crm/backend/.env.prod`
  - `/opt/idm_crm/backend/secrets/google-service-account.json`
  - `/opt/idm_crm/nginx/default.conf`
  - `/opt/idm_crm/.deploy_state`
  - Docker volume `certbot_conf` (`/etc/letsencrypt`)

---

## M. Security Checklist

- [ ] SSH port `22` restricted to your admin IP only.
- [ ] Ports `8000`, `8080`, `9000` are **not** exposed in the EC2 Security Group.
- [ ] `backend/.env.prod` has `DEBUG=False`, `ENVIRONMENT=production`, `CORS_ORIGINS=https://crm.inteleraai.com`.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is only in `backend/.env.prod` (never in frontend or GitHub `VITE_*`).
- [ ] `WEBHOOK_SECRET` is strong (`openssl rand -hex 32`) and stored only in EC2 `.env` and GitHub Secrets.
- [ ] Webhook endpoint is reachable only over HTTPS (`https://crm.inteleraai.com/webhook/deploy`).
- [ ] All containers run non-privileged with log rotation enabled.

---

## N. Cost & Resource Considerations (`t3.small`)

- **2 GB RAM:** Docker Compose sets explicit memory limits (`backend: 768M`, `frontend: 256M`, `nginx: 192M`, totaling `1216M` for always-on containers, plus `~25M` for host `idm-webhook.service`). Docker images are built in GitHub Actions — **never** run `npm run build` or heavy image builds on EC2.
- **25 GB Disk:** Clean up unused old GHCR images safely **without** removing the active image or rollback (`PREVIOUS_SHA`) image:
  ```bash
  # Inspect active & rollback SHAs first:
  cat /opt/idm_crm/.deploy_state
  # Remove only dangling/unused images older than 7 days while containers are running:
  docker image prune -a --filter "until=168h"
  ```
  > [!CAUTION]
  > **Never** run `docker compose down -v` or `docker volume prune` — doing so would delete your SSL certificates (`certbot_conf`).

---

## O. First Deployment Verification Checklist

- [ ] `https://crm.inteleraai.com` loads over HTTPS with a valid Let's Encrypt padlock.
- [ ] `https://crm.inteleraai.com/health` returns `{"status":"healthy","application":"Intelera DM Portal API"}`.
- [ ] Refreshing a nested route (e.g. `https://crm.inteleraai.com/admin`) loads the SPA without 404.
- [ ] Admin login succeeds and `/admin/clients/{id}` loads overview, campaigns, leads, and calendar.
- [ ] Client login succeeds and `/client` loads Reels/Posts commitments, Campaigns, Leads, Reminders, and Activity History.
- [ ] Google Sheets manual and scheduled synchronization works (1 backend worker running).
