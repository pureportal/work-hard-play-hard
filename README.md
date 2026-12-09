# Northstar

[![CI](https://github.com/pureportal/work-hard-play-hard/actions/workflows/ci.yml/badge.svg)](https://github.com/pureportal/work-hard-play-hard/actions/workflows/ci.yml)
[![Release](https://github.com/pureportal/work-hard-play-hard/actions/workflows/release.yml/badge.svg)](https://github.com/pureportal/work-hard-play-hard/actions/workflows/release.yml)

![Northstar virtual office](apps/client/src/assets/blockbench-office.webp)

Northstar is a self-hosted virtual office for distributed teams. It combines a persistent, shared workspace with realtime presence, conversations, configurable rooms, office building, and lightweight social activities. The same React client runs in the browser and in the desktop and Android applications.

## Inside the office

- See who is online, where they are, and whether they are available, busy, away, or do not want to be disturbed.
- Move between shared floors by clicking or tapping a destination, using a keyboard, or taking a portal.
- Chat in team, room, meeting, and direct conversations, with unread counts and image attachments.
- Wave, react, high-five, ring the office gong, sit together, and opt in to carrying interactions.
- Start direct-call and walk-up session flows, or use meeting views with participant state, chat, reactions, and local microphone and camera controls.
- Keep private rooms assigned to specific people and let visitors knock for access.
- Draw walls, add doors and windows, furnish rooms, change access rules, and edit the live office when you have build permission.
- Customize your avatar and, as the owner, the application name, logo, colors, login layout, registration policy, roles, and permissions.
- Play solo or multiplayer games, including Falling Blocks and three Tic-Tac-Toe variants, earn coins, claim a daily reward, and use purchased items in rooms where placement is enabled.

## Use Northstar

Open the web address supplied by the person hosting your office. Sign in with a passkey or password, or with an email link when the server sends email. Packaged clients open the server's sign-in page in your system browser; choose **Server** there to connect to another Northstar installation.

Installed clients ask for your private server's HTTPS origin, such as `https://office.example.com`, on first launch. The address is saved on the device and can be changed on the sign-in screen, in Settings, or after a connection error. Switching servers disconnects the current office. Desktop installers for Windows and macOS, Linux DEB and AppImage packages, and the Android APK are published on the [latest release](https://github.com/pureportal/work-hard-play-hard/releases/latest). Android 7.0 or newer is required. Packaged clients do not include a server or database.

Once inside:

1. Click or tap the floor to walk there. `WASD` and the arrow keys also move your avatar.
2. Select a person or object to show the actions available at that location.
3. Use **People** to find coworkers, update access, wave, message, call, or travel to someone.
4. Use **Messages** for team, room, meeting, and direct conversations.
5. Enter an open room directly; assigned rooms can offer a knock action when their owner enables it.
6. Use number keys `1`–`6` for quick reactions.

## Self-host with Docker

You need Git and Docker with Docker Compose.

```bash
git clone https://github.com/pureportal/work-hard-play-hard.git
cd work-hard-play-hard
cp .env.example .env
```

On Windows PowerShell, copy the settings file with:

```powershell
Copy-Item .env.example .env
```

Open `.env`, replace `POSTGRES_DB_PASSWORD` and `AUTH_SECRET` (for example with `openssl rand -base64 48`), and set `NORTHSTAR_PUBLIC_URL` to the exact HTTPS origin people will use. The default `http://localhost:8080` is suitable for local use. Set `SMTP_HOST` and `SMTP_FROM` to enable email sign-in, account recovery, and invitation emails.

Start the application:

```bash
docker compose pull
docker compose up --detach --wait
```

An empty installation has no accounts and no default credentials. The server prints a one-time setup token to its log:

```bash
docker compose logs server | grep "setup token"
```

Open [http://localhost:8080](http://localhost:8080) and enter the token to create the owner account. A new token is printed on each start until the owner exists. Later accounts join through invitations, registration settings, or the instance sign-in connection an owner can configure under **Server settings → Sign-in**; that provider may run on your local network if it uses HTTPS. Without SMTP, creating an invitation gives you a link to share.

To run the optional public landing page as well, enable its Compose profile:

```bash
docker compose --profile landing pull
docker compose --profile landing up --detach --wait
```

It is available on [http://localhost:8081](http://localhost:8081) by default.

### Operate the deployment

```bash
docker compose ps
docker compose logs --follow server client postgres
docker compose restart
docker compose down
```

`docker compose down` leaves stored data intact. Back up the `northstar-postgres` volume, which includes chat images. Do not run `docker compose down --volumes` unless you intend to delete the installation's data.

The server applies pending database migrations before accepting traffic. For a deployment exposed beyond the local machine, terminate HTTPS at a reverse proxy and send traffic to the client service on port `8080`; its Nginx configuration forwards both the REST API and realtime WebSocket connection to the server. Keep PostgreSQL and the server port off the public network.

### Configuration

The copied [`.env.example`](.env.example) contains the normal deployment settings.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB_NAME` | PostgreSQL database name; defaults to `workHardPlayHard`. |
| `POSTGRES_DB_USERNAME` | PostgreSQL user; defaults to `postgres`. |
| `POSTGRES_DB_PASSWORD` | PostgreSQL password. Compose requires this value. |
| `POSTGRES_DB_HOST` | Database host used when the server runs outside Compose; defaults to `10.10.0.1`. |
| `POSTGRES_DB_PORT` | Database port used when the server runs outside Compose; defaults to `5432`. |
| `NORTHSTAR_PUBLIC_URL` | Public web-client origin used for client links and allowed browser access; defaults to `http://localhost:8080`. |
| `NORTHSTAR_PORT` | Host port for the web client; defaults to `8080`. |
| `NORTHSTAR_LANDING_PORT` | Host port for the optional landing site; defaults to `8081`. |
| `NORTHSTAR_VERSION` | Tag used for the published Northstar container images; defaults to `latest`. |
| `CLIENT_ORIGINS` | Comma-separated additional HTTP or HTTPS client origins allowed by the API. |
| `AUTH_SECRET` | Secret for sessions and tokens, at least 32 random bytes. Compose requires this value. |
| `AUTH_SECRET_PREVIOUS` | Previous `AUTH_SECRET` while rotating it, so existing sessions stay valid. |
| `PASSWORD_BREACH_CHECK` | Reject passwords found in known breaches; set to `off` on servers without internet access. Defaults to `on`. |
| `RECOVER_ACCOUNT_EMAIL` | Prints a one-time sign-in link for this account to the server log on start, valid for 24 hours. Use it when an account has lost all sign-in methods, then remove it. |
| `TRUST_PROXY` | Proxy addresses whose forwarded headers are trusted; defaults to `uniquelocal`. |
| `SMTP_HOST` | SMTP server hostname. Setting this with `SMTP_FROM` enables email delivery. |
| `SMTP_PORT` | SMTP server port; defaults to `587`, or `465` when `SMTP_SECURE=true` and the port is empty. |
| `SMTP_SECURE` | Use TLS from connection start; set to `true` for port `465`. Otherwise STARTTLS is required. |
| `SMTP_USERNAME` | SMTP username. Set this together with `SMTP_PASSWORD` when authentication is required. |
| `SMTP_PASSWORD` | SMTP password. |
| `SMTP_FROM` | Sender address, optionally with a display name, such as `Northstar <office@example.com>`. |

When running the server directly, `HOST` defaults to `127.0.0.1`, `PORT` to `3001`, and `CLIENT_URL` to `http://127.0.0.1:5173`. In production, non-loopback client URLs must use HTTPS.

## Current scope

Each Northstar server hosts one team and one persistent office. New installations start with an empty floor.

Open calls form around coworkers; room meetings provide private conversations. Meeting scheduling is not implemented.

## Development

Local development requires:

- Node.js 24 or newer
- pnpm 10.33.2, as pinned by `packageManager`
- PostgreSQL; the deployment and CI use PostgreSQL 16
- Rust and the platform-specific [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) only for desktop or mobile builds

Install dependencies:

```bash
corepack enable
pnpm install
```

Create the `workHardPlayHard` database and export the `POSTGRES_DB_HOST`, `POSTGRES_DB_PORT`, `POSTGRES_DB_NAME`, `POSTGRES_DB_USERNAME`, and `POSTGRES_DB_PASSWORD` values for that database. Then start the API and web client together:

```bash
pnpm dev
```

The API listens on [http://127.0.0.1:3001](http://127.0.0.1:3001), and the Vite client on [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/v1`, including WebSocket upgrades, to the API. Database migrations run automatically at server startup.

Use the server package to inspect or create migrations:

```bash
pnpm --filter @workhard/server migration:check
pnpm --filter @workhard/server migration:create
pnpm --filter @workhard/server migration:up
```

Useful development commands:

For an intentionally populated workplace, see [Workplace seeding](docs/workplace-seeding.md). New servers receive a minimal open studio and terrace without simulated people or activity.

| Command | Result |
| --- | --- |
| `pnpm dev:server` | Start only the Fastify server in watch mode. |
| `pnpm dev:client` | Start only the browser client. |
| `pnpm dev:landing` | Start the public landing site. |
| `pnpm dev:desktop` | Start the server and Tauri desktop client. |
| `pnpm check` | Validate release metadata, lint, type-check, test, build, and run static UI checks. |
| `pnpm e2e:chess` | Build the client and verify chess with three browser sessions, controlled clocks, and an isolated test application. Screenshots go to `artifacts/`. |
| `pnpm e2e` | Verify empty-workspace registration, building, and reload with an isolated test application. |
| `pnpm e2e:building` | Run building-system browser checks with an isolated test application. |

### Build clients

```bash
pnpm build
pnpm build:client
pnpm build:server
pnpm build:landing
pnpm build:desktop
```

The browser build uses its current origin as the server unless `VITE_SERVER_URL` is set. Installed clients have no default server and ignore that browser setting. They require HTTPS with a trusted certificate and a production server, whose secure session cookies support requests from the app. The server already accepts the Tauri origins. The landing build reads `VITE_CLIENT_URL` for its web link and defaults to `/app/`; its download link points to this repository's latest GitHub release.

Packaging needs `THIRD_PARTY_NOTICES.md` in the repository root, and every package fails without it. Generate it with `pnpm licenses:notices`, which needs `pureportal-kit` checked out next to this repository and `cargo-about`. Container images, desktop bundles and the Android release APK include it.

Desktop packaging builds for the current operating system and requires Rust plus that platform's Tauri system dependencies.
Native builds use `apps/client/dist-native`, independently of the web build in `apps/client/dist`, and package the optimized game images without their source PNGs. After `pnpm --filter @workhard/client build:native`, set `NORTHSTAR_CLIENT_DIST=apps/client/dist-native` when running `pnpm test:native-client` to check the packaged frontend.

Android builds additionally require JDK 21, Android platform 36, build tools 36.1.0, NDK 30.0.14904198, and the Rust targets `aarch64-linux-android`, `armv7-linux-androideabi`, and `x86_64-linux-android`. Set `JAVA_HOME`, `ANDROID_HOME`, and `NDK_HOME` to these installations before initializing the Android project.

```bash
pnpm android:init
pnpm build:android
```

`android:init` generates `apps/client/src-tauri/gen/android`; the directory is intentionally ignored by Git. To create `artifacts/android/northstar-android.apk`, set the signing variables and run:

```bash
pnpm build:android:signed
```

The required variables are `ANDROID_HOME`, `ANDROID_BUILD_TOOLS_VERSION`, `ANDROID_SIGNING_STORE_FILE`, `ANDROID_SIGNING_STORE_PASSWORD`, `ANDROID_SIGNING_KEY_ALIAS`, and `ANDROID_SIGNING_KEY_PASSWORD`.

The Google Play edition buys Pro through Play for the server it is connected to. Build it with `VITE_BILLING_CHANNEL=google-play` and the `play` Cargo feature:

```bash
VITE_BILLING_CHANNEL=google-play pnpm --filter @workhard/client tauri android build --aab --features play --ci
```

Gradle loads the PurePortal Play Billing library from GitHub Packages. Set `GITHUB_ACTOR` and a `GITHUB_TOKEN` with `read:packages`, or `gpr.user` and `gpr.key` in `~/.gradle/gradle.properties`.

## Project structure

| Path | Responsibility |
| --- | --- |
| `apps/client` | React 19 and PixiJS client, Vite web build, and Tauri desktop/Android shell. |
| `apps/server` | Fastify REST/WebSocket server, authoritative world runtime, MikroORM migrations, and PostgreSQL persistence. |
| `apps/landing` | Small public Vite site that links to the office. |
| `packages/shared` | Shared protocol, building, geometry, assets, economy, and game types and rules. |
| `scripts` | Release validation, static UI checks, browser checks, Android signing, and workspace capture tools. |
| `docs` | Building-system notes and the product/technical specification. |

The server owns movement, collision, room access, layout changes, calls, reactions, and game state. Clients exchange commands and snapshots over `/v1/realtime`; accounts, workspace state, conversations, layouts, economy, character appearances, and branding are stored in PostgreSQL. Chat images are stored as PostgreSQL binary data with a 64 MiB server memory cache.

See [Building system](docs/building-system.md) for the layout and room-detection model.

## Releases

Pull requests run the full workspace checks; relevant client changes also package the desktop and Android clients. Pushes to `main` publish `main` and commit-tagged Linux/AMD64 and Linux/ARM64 images for the server, web client, and landing site to GHCR.

When the workspace version changes, the release workflow also publishes versioned container images and creates a GitHub release containing Windows, macOS, and Linux desktop packages, a signed universal Android APK, and SHA-256 checksums. Versions in the root packages, workspace packages, Tauri configuration, Cargo manifest, and Cargo lockfile must match.

Desktop clients check the connected server's version on launch, reconnect, when the app returns to the foreground, and every five minutes. When it differs, they install the signed package from that exact version's GitHub release and restart. The release is published before the versioned server container image. Updates need a reachable public release, and clients installed before updater support need a manual reinstall once. Rolling back to v11.1.0 or earlier also needs a manual reinstall because those releases have no signed updater package. Linux DEB updates may request administrator authentication.

The updater signing key is stored as the `TAURI_SIGNING_PRIVATE_KEY` GitHub Actions secret. Back up the private key from `artifacts/updater-signing/northstar.key` securely; losing it prevents updates to installations using the embedded public key. Packaging checks use a temporary key and do not produce installable updates for release clients.

Release maintainers configure `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` as GitHub Actions secrets. Preserve this keystore for future APK updates. Pull-request and manual packaging runs use a temporary test key; those APKs cannot update a release installation or another run's test installation. Windows installers are unsigned unless Windows code signing is configured in Tauri; production distribution should use an Authenticode certificate. Linux packages target Ubuntu 24.04 or newer distributions with compatible WebKitGTK. The release workflow needs permission to write repository contents and GHCR packages; releases appear after a version bump on `main` passes validation and packaging.

## Help

If Northstar is not starting, check `docker compose ps` and the relevant lines from `docker compose logs`. When opening a [GitHub issue](https://github.com/pureportal/work-hard-play-hard/issues), include those details, the client platform, and the Northstar version, but remove passwords, cookies, invitation links, and other secrets.

## Licence

Northstar is licensed under the [Fair Core License, Version 1.0, ALv2 Future License](LICENSE.md). Each release becomes available under the Apache License 2.0 two years after it is published. Paid features need a plan from PurePortal.
