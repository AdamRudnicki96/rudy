# Running Rudy in Docker

Run the headless Rudy server in a hardened, non-root Linux container and connect to it from the desktop app, browser, or mobile app.

> Note: Keeping coding agents or builds out of the server container? This image bundles the Rudy server and web UI without host provider CLIs—ideal for remote environments, containers, or control-plane hosts.

## Quickstart

Create a persistent data directory owned by container UID/GID `10001:10001` (matching the image's non-root `rudy` user):

```sh
mkdir -p ./data/rudy
sudo chown -R 10001:10001 ./data/rudy
chmod 700 ./data/rudy
```

Start the server using [compose.example.yml](../../deploy/docker/compose.example.yml):

```sh
docker compose -f deploy/docker/compose.example.yml up -d rudy
```

Verify the container is healthy:

```sh
curl -fsS http://127.0.0.1:3773/.well-known/t3/environment
```

## Security posture

[compose.example.yml](../../deploy/docker/compose.example.yml) applies defense-in-depth defaults:

- Runs as non-root `10001:10001` with `cap_drop: [ALL]` and `no-new-privileges: true`.
- Binds strictly to loopback (`127.0.0.1:3773:3773`) so unencrypted HTTP is never exposed on LAN or public interfaces.
- Sets resource caps (`mem_limit: 2560m`, `memswap_limit: 3072m`, `cpus: 2.0`, `pids_limit: 256`).
- Mounts only the Rudy state directory (`/data/rudy`), with no Docker socket or host SSH key mounts.

## Exposing over HTTPS

Publish the localhost port over HTTPS using a TLS-terminating proxy that forwards `X-Forwarded-Proto: https` (required for secure session cookies, DPoP, and OAuth callbacks).

With **Tailscale Serve** (tailnet-only HTTPS):

```sh
tailscale serve --bg --https=443 http://127.0.0.1:3773
```

Confirm nothing is exposed to the public internet with `tailscale serve status` and `tailscale funnel status`.

## Pairing and managing devices

Inside a container without host Tailscale CLI access, issue pairing links directly via `docker exec` using your public HTTPS URL:

```sh
docker exec rudy t3 auth pairing create \
  --base-url https://<your-host> \
  --ttl 15m \
  --label "Laptop"
```

Open the printed `/pair#token=...` URL in a browser, or enter `https://<your-host>` and the one-time token in the desktop or mobile app.

Manage active pairing links and sessions:

```sh
docker exec rudy t3 auth pairing list
docker exec rudy t3 auth session list
docker exec rudy t3 auth session revoke <session-id>
```

## Environment identity and provider CLIs

Configure how the container appears in connected clients using `hostname`, `T3CODE_ENVIRONMENT_LABEL` (display label, default `rudy`), and `T3CODE_ENVIRONMENT_MACHINE_KIND` (machine icon/kind such as `server` or `cloud`, default `server`) in your Compose file.

The image includes common CLI utilities (`git`, `gh`, `jq`, `ripgrep`, `python3`, `procps`, `unzip`, `zstd`) while keeping provider CLIs user-owned inside `/data/rudy`. `NPM_CONFIG_PREFIX=/data/rudy/.local` is preconfigured and `/data/rudy/.local/bin` is first on `PATH` (owned by UID `10001`), so CLIs installed via `docker exec rudy` survive container image updates and work with Rudy's in-app updater:

```sh
# Claude Code (native installer)
docker exec rudy bash -c 'curl -fsSL https://claude.ai/install.sh | bash'

# OpenCode v2
docker exec rudy npm install -g @opencode/cli

# Codex CLI
docker exec rudy npm install -g @openai/codex
```

## Updating and rolling back

State (`userdata/statev2.sqlite`, settings, secrets) lives outside the container in `/data/rudy`, so container upgrades preserve everything across restarts.

To update to the latest `main` build:

```sh
docker compose -f deploy/docker/compose.example.yml pull rudy
docker compose -f deploy/docker/compose.example.yml up -d rudy
```

To roll back or pin to a specific commit image:

```sh
RUDY_IMAGE=ghcr.io/adamrudnicki96/rudy-server:<git-sha> \
  docker compose -f deploy/docker/compose.example.yml up -d rudy
```

## Building locally from source

To build an `amd64` image locally instead of pulling from GHCR:

```sh
docker buildx build \
  --platform linux/amd64 \
  -f deploy/docker/Dockerfile \
  -t rudy-server:local \
  --load \
  .
```

Then start with `RUDY_IMAGE=rudy-server:local`. See [Remote access](./remote-access.md) for client routing and [Running Rudy in the background](./background-service.md) for non-Docker host installs.
