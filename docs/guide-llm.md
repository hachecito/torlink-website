# Deploying torlink web on a VPS behind Tailscale

A step-by-step runbook for a human or an LLM agent. It covers a private deployment: the web UI is reachable only from your own devices over Tailscale, never from the public internet. Every value below is a placeholder written as `<LIKE_THIS>`.

## Rules for an agent following this guide

- Never print, log or commit secrets: `API_TOKEN`, `FILES_TOKEN`, `SESSION_SECRET`, `UI_PASSWORD`. To check a value, print its length, not its content.
- Stop and ask the human for anything that needs their browser: the Tailscale login link, admin-console settings, ACL edits.
- Do not run `tailscale up` with changed flags on a working node without warning the human first. It can log the node out (see "Gotchas").
- Do not stop, restart or reconfigure services you did not create on the target machine.

## What you end up with

- Three containers from one compose file: `web` (the UI and an authenticated proxy), `api` (the torrent engine) and `files` (read-only file server).
- Only `web` is published, bound to the VPS's Tailscale address. `api` and `files` stay on the internal Docker network.
- Downloads are stored on the VPS, in a host folder bind-mounted into the containers. Files reach your computer only when you click a file link in the UI (plain HTTP download through Tailscale).
- Deletion is manual, from the UI, with a few seconds to undo.

## 0. Prerequisites

- A Linux VPS with Docker and the Compose plugin, and a user that can run `docker` and `sudo`.
- A Tailscale account. The VPS and your personal computer must log in to the **same** account.
- A free TCP port for the UI. The project default is `8787`; if another service already uses it, pick another one (`<UI_PORT>`) and check with `ss -tlnp | grep :<UI_PORT>`.
- Optional but recommended: forward the torrent peer port (default `51413`, TCP and UDP) on your router or firewall to the VPS. Without it downloads work, with fewer peers.

## 1. Get the code and configure

```bash
git clone <REPO_URL> torlink-web && cd torlink-web
mkdir -p <DOWNLOAD_DIR>          # where finished downloads will live on the host
cp .env.example .env && chmod 600 .env
```

Fill `.env`:

| Variable | Value |
| --- | --- |
| `HOST_DOWNLOAD_DIR` | absolute path of `<DOWNLOAD_DIR>` |
| `UI_BIND` | the VPS's Tailscale IPv4 address (step 3). Use `127.0.0.1` for local-only |
| `UI_PORT` | `<UI_PORT>` |
| `PEER_PORT` | `51413` unless it is taken |
| `API_TOKEN`, `FILES_TOKEN`, `SESSION_SECRET` | 32 random bytes each, hex: `openssl rand -hex 32` |
| `UI_PASSWORD` | **at least 12 characters** |
| `COOKIE_SECURE` | `0` while you also use plain HTTP, `1` once you only use HTTPS |

Checks before starting:

- If `UI_PASSWORD` is shorter than 12 characters the web container starts but answers **503** on every page, by design (`UI_PASSWORD must be at least 12 characters`). Check the length, never the value.
- The containers run as the unprivileged `node` user (uid 1000). The download folder must be writable by uid 1000, which is the default first user on most distributions.
- Generate fresh secrets for every machine. Never reuse the ones from another deployment.

## 2. Install Tailscale on the VPS

```bash
curl -fsSL https://tailscale.com/install.sh | sudo sh
sudo systemctl enable --now tailscaled      # start at boot
sudo tailscale up                           # prints a login URL
tailscale ip -4                             # the address for UI_BIND
```

`tailscale up` prints a URL. The human opens it in a browser and signs in; the command finishes when they do. Run it in the background with a timeout if you drive it over SSH, and read its output from a file:

```bash
sudo nohup tailscale up --timeout=300s > /tmp/ts-up.log 2>&1 &
sleep 6; cat /tmp/ts-up.log
```

On your personal computer: install Tailscale from the official download page and sign in with the same account. It only has to be running when you want to reach the VPS. The VPS keeps working and downloading when your computer is off.

## 3. Start the stack bound to the Tailscale address

Set `UI_BIND=<VPS_TAILSCALE_IP>` in `.env`, then:

```bash
docker compose up -d --build
docker compose ps
```

Docker cannot bind a port to an address that does not exist yet. After a reboot, if the containers start before Tailscale is up, `web` fails with a "cannot assign requested address" error. Enabling `tailscaled` at boot (step 2) normally prevents it; if it still happens, run `docker compose up -d` again once Tailscale is up.

Verify from your personal computer (not from the VPS):

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://<VPS_TAILSCALE_IP>:<UI_PORT>/login      # expect 200
curl -s -o /dev/null -m 5 -w "%{http_code}\n" http://<VPS_LAN_IP>:<UI_PORT>/login       # expect 000 (not reachable)
```

Changing `.env` (for example the password) takes effect with `docker compose up -d`, which recreates only the containers whose configuration changed.

## 4. HTTPS with `tailscale serve` (optional, recommended)

In the Tailscale admin console, under DNS, make sure MagicDNS is on and enable **HTTPS Certificates**. These are account settings the human must change.

Then, on the VPS:

```bash
sudo tailscale serve --bg --https=443 http://<VPS_TAILSCALE_IP>:<UI_PORT>
tailscale serve status
```

The UI is then at `https://<MACHINE_NAME>.<TAILNET_NAME>.ts.net/`, with a valid certificate, visible only inside your tailnet. The first request can take several seconds while the certificate is issued.

Notes:

- `serve` only publishes what you configure. It does not touch other services on the machine.
- `serve` accepts HTTPS ports `443`, `8443` and `10000` only. Another service on a different port stays plain HTTP and keeps working on the Tailscale address.
- The configuration is persistent across reboots. Remove it with `sudo tailscale serve --https=443 off`.
- Do not use `tailscale funnel`: that publishes to the public internet.
- Once you use only the HTTPS URL, set `COOKIE_SECURE=1` and run `docker compose up -d`. From then on the plain-HTTP URL no longer lets you log in.

## 5. Tailscale Services (optional)

A Service gives the app its own name, for example `https://<SERVICE_NAME>.<TAILNET_NAME>.ts.net/`, independent of the machine name. For one person with one server the benefit is small; skip this section unless you want it. The order matters.

1. **Define a tag in the ACL** (admin console, Access controls), inside `tagOwners`:
   ```json
   "tagOwners": { "tag:<HOST_TAG>": ["autogroup:admin"] }
   ```
2. **Tag the VPS from the admin console** (Machines, the machine's menu, Edit ACL tags). Do **not** do it with `sudo tailscale up --advertise-tags=...` on a working node: that logs the node out ("Logged out.") and you must authenticate again. If the tag is not defined in `tagOwners`, the login fails with `requested tags [tag:...] are invalid or not permitted`.
3. **Create the Service** in the admin console (Services): name `<SERVICE_NAME>`, port `tcp:443`. The port defined here must match the port you serve in the next step, or the status shows `Advertising the service, but some required ports are missing`.
4. **Advertise it from the VPS:**
   ```bash
   sudo tailscale serve --service=svc:<SERVICE_NAME> --https=443 http://<VPS_TAILSCALE_IP>:<UI_PORT>
   ```
   An untagged node is refused with `service hosts must be tagged nodes`.
5. **Approve the host** in the admin console (Services, the new service, pending host).
6. **Allow access in the ACL** if the service does not respond from your computer. Add a grant such as:
   ```json
   { "src": ["autogroup:member"], "dst": ["svc:<SERVICE_NAME>"], "ip": ["tcp:443"] }
   ```
   Symptom of a missing grant: the name resolves but connecting times out, and `tailscale ping <SERVICE_IP>` says `no matching peer`.

Remove the service config from the VPS with `sudo tailscale serve clear svc:<SERVICE_NAME>`.

## 6. Final verification

From your personal computer, with Tailscale running:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<MACHINE_NAME>.<TAILNET_NAME>.ts.net/login   # 200
```

Then log in with a real browser. A `curl` test alone is not enough (see the CSRF note below). Search, start a small public-domain download, check the progress bar, open its file list and download a file, then delete it from the UI.

## Gotchas learned the hard way

- **Login says "Cross-site ... forbidden".** The login form is protected against cross-site requests in `web/src/middleware.ts`. Two traps:
  - Astro's built-in `checkOrigin` compares the browser's `Origin` with the address the server listens on inside the container, so it rejects every login behind Docker, Tailscale or any proxy. This project disables it and compares `Origin` with the `Host` header instead.
  - With `Referrer-Policy: no-referrer`, Chrome sends `Origin: null` on same-origin form posts. The project uses `same-origin`. Browsers also omit `Sec-Fetch-Site` on plain HTTP to non-localhost addresses, so a flow that works on `localhost` can break on the Tailscale address. Always test login in a real browser over the real URL.
- **503 on every page.** Almost always `UI_PASSWORD` shorter than 12 characters or a missing variable. The response body lists what is missing.
- **Port already in use.** Check before choosing, and remember that on Windows hosts the range 4301-4400 is reserved by the system.
- **Over SSH, `pkill -f "<text>"` can kill your own session**, because the remote shell's command line contains `<text>`. Use a bracket trick such as `pkill -f "[t]ailscale up"`.
- **A package-manager error during the Tailscale install** (for example a broken `dpkg` state for unrelated packages) does not necessarily mean Tailscale failed. Check `dpkg -s tailscale` and `tailscale version`.
- **Docker publishes ports around host firewalls such as `ufw`.** Keep the UI bound to the Tailscale address (or `127.0.0.1` behind `serve`), not `0.0.0.0`.
- **Supply-chain policy.** The image installs with pnpm, `--ignore-scripts` and `minimumReleaseAge`: a freshly published dependency (under 24 hours old) makes `docker compose build` fail with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. Wait a day or regenerate the lockfile with the same pnpm major version as the container.
- **Contents.** Only use this with content you have the right to download. Downloads live on the VPS until you delete them from the UI.
