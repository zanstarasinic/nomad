# Running NOMAD

The same code runs in two ways:

| | Localhost mode | 24/7 server mode |
|---|---|---|
| Where | your Mac or Linux computer | a small EU server (e.g. Hetzner) |
| Who can open it | only that computer (`127.0.0.1`) | only your own devices, over Tailscale |
| Bank sync | when you click *Sinhroniziraj*, plus 07:00 if it is running | every morning at 07:00 |
| Phone | – | NOMAD on the iPhone home screen, morning summary via ntfy (optional) |

All data lives in `./data`: the database, the bank key and daily backups. Nothing in `./data` is ever committed or put into the Docker image.

---

## 1. Localhost mode (Mac / Linux / friends)

With Docker:

```bash
git clone https://github.com/zanstarasinic/nomad.git && cd nomad
cp .env.example .env            # optional: only needed for bank sync
docker compose up -d --build    # → http://localhost:8000
```

Without Docker (needs Python 3.11+ and Node 20+):

```bash
git clone https://github.com/zanstarasinic/nomad.git && cd nomad
cp .env.example .env
./scripts/run_local.sh          # → http://localhost:8000   (--build after pulling changes)
```

To fill it with data, import a CSV export under *Sinhronizacija in pravila*, or connect a bank (see the README: Enable Banking).

If you used NOMAD before the `./data` folder existed: on the first start `./finance.db` and `./private.pem` are **copied** into `./data`. Once everything looks right you can delete the old copies.

---

## 2. 24/7 server (Hetzner EU VPS + Tailscale + iPhone)

NOMAD has **no login**. It is safe only because nobody but your own devices can reach it. Tailscale gives the server a private address that only your devices can use, and NOMAD listens only on that address.

### 2.1 Server

Create an Ubuntu 24.04 or Debian 12 server in an EU location (e.g. Hetzner CX22, Falkenstein or Helsinki) with your SSH key. Then, as root:

```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh                    # Docker + compose plugin
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up                                              # open the printed link, log in with your Tailscale account
tailscale ip -4                                           # e.g. 100.101.102.103  ← your BIND_HOST
```

In the Tailscale admin console, give the machine a short name (e.g. `nomad`). With MagicDNS on, it is reachable as `nomad.<your-tailnet>.ts.net`.

### 2.2 Firewall

> **Before you enable the firewall**, check from your Mac that SSH works over Tailscale:
> `ssh root@100.101.102.103` (the Tailscale IP). If it does not, keep `ufw allow OpenSSH` below, or you will lock yourself out.

```bash
ufw default deny incoming
ufw default allow outgoing
ufw allow in on tailscale0
# ufw allow OpenSSH          # only if you still need SSH over the public IP
ufw enable
```

Docker's published ports **bypass ufw**. That is why `BIND_HOST` must be the Tailscale IP: the port then does not exist on the public network at all. Never set `BIND_HOST=0.0.0.0` on this server.

### 2.3 NOMAD

```bash
git clone https://github.com/zanstarasinic/nomad.git /opt/nomad && cd /opt/nomad
cp .env.example .env && chmod 600 .env
mkdir -p data && chmod 700 data
```

Copy your data and key from the Mac (run on the Mac, in the project folder, while NOMAD is stopped there):

```bash
scp data/finance.db data/private.pem root@100.101.102.103:/opt/nomad/data/
```

Edit `/opt/nomad/.env`:

```ini
EB_APP_ID=…                        # same as on the Mac
BIND_HOST=100.101.102.103          # tailscale ip -4
ALLOWED_HOSTS=nomad.<your-tailnet>.ts.net
PORT=8000
AUTO_SYNC_ENABLED=true
AUTO_SYNC_HOUR=7
TZ=Europe/Ljubljana
BACKUP_RETENTION_DAYS=14
NTFY_URL=                          # see 2.5
```

Start it:

```bash
chmod 600 data/*
docker compose up -d --build
docker compose ps                  # STATUS should become "healthy"
curl http://100.101.102.103:8000/api/health
```

**After a reboot** the Tailscale address must exist before Docker opens the port. Let Docker wait for Tailscale:

```bash
mkdir -p /etc/systemd/system/docker.service.d
printf '[Unit]\nAfter=tailscaled.service\nWants=tailscaled.service\n' > /etc/systemd/system/docker.service.d/tailscale.conf
systemctl daemon-reload
```

### 2.4 Bank consent (every 180 days)

The consent and session ids from the Mac are in `finance.db`, so sync keeps working until the consent expires. To renew it, or to connect a bank for the first time:

```bash
docker compose exec -it nomad python -m ingestion.enable_banking connect nlb      # or revolut
```

It prints a link. Open it on any device, log in to the bank, then paste the full address you land on back into the terminal. That page does not need to load.

`EB_REDIRECT_URL` must stay exactly the redirect URL registered on your Enable Banking application. Production applications accept only `https` addresses, so keep the one that already works (e.g. `https://localhost:8080/callback`). A `http://<tailscale-name>:8000/callback` address would be rejected.

The morning summary warns 14 days before a consent expires.

### 2.5 Morning summary on the phone (optional)

1. Install **ntfy** on the iPhone and subscribe to a topic with a long random name, e.g. `nomad-7f3k29xq81`.
2. In `.env`: `NTFY_URL=https://ntfy.sh/nomad-7f3k29xq81`, then `docker compose up -d`.

Every morning after the sync you get, in Slovenian, how much is safe to spend today, new anomalies or price rises, and consent warnings.

The message passes through the ntfy server, and anyone who knows the topic name can read it. Use a long random name, or run your own ntfy server inside your tailnet and point `NTFY_URL` at it.

### 2.6 iPhone home screen

1. Install **Tailscale** on the iPhone and log in with the same account.
2. In Safari open `http://nomad.<your-tailnet>.ts.net:8000` (or `http://100.101.102.103:8000`).
3. Share → **Add to Home Screen**. NOMAD opens full screen, with its own icon.

### 2.7 Day to day

| Task | Command (in `/opt/nomad`) |
|---|---|
| Update | `git pull && docker compose up -d --build` |
| Logs | `docker compose logs -f --tail 100` |
| Status | `curl http://<BIND_HOST>:8000/api/health` |
| Backup now | *Sinhronizacija in pravila → Naredi kopijo zdaj*, or `curl -X POST -H "Origin: http://<BIND_HOST>:8000" http://<BIND_HOST>:8000/api/backup` |
| Restore a backup | `docker compose down && rm -f data/finance.db-wal data/finance.db-shm && cp data/backups/finance_YYYY-MM-DD.db data/finance.db && docker compose up -d` |

Backups in `data/backups` protect against mistakes, not against losing the server. Copy them to your Mac now and then:

```bash
rsync -a root@100.101.102.103:/opt/nomad/data/backups/ ~/nomad-backups/
```
