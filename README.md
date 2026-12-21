# TTMM — Tu Tera, Main Mera

**Split bills, not friendships.** A free, offline-first expense splitter for trips, flats and friends:
Google sign-in, mixed item-wise bills (tax split equally), trip days, UPI payment links, WhatsApp sharing,
and an installable PWA that works on every screen size.

## Repo

| Path | What |
|---|---|
| `packages/domain` | Pure TypeScript money engine shared by app and API: splits, mixed itemized bills, balances, simplify debts, trip days, UPI links, WhatsApp text, receipt parsing, sync schemas. Fully unit-tested. |
| `apps/web` | React + Vite + Tailwind PWA with [neobrutalism.dev](https://www.neobrutalism.dev) components. `/design` is the living style guide; `/pay` is the public UPI pay page. |
| `apps/api` | Hono (Node) API + Drizzle ORM + PostgreSQL. Host-agnostic: configured only by env vars. |

## Run locally

```bash
npm install
npm test                      # domain + API tests (API tests use an in-process Postgres, no Docker needed)

npm run dev:web               # http://localhost:5173  (open /design for the style guide)

# API (needs Postgres):
docker compose up -d db
cp .env.example apps/api/.env
npm run db:migrate -w @ttmm/api
npm run dev:api               # http://localhost:8787/healthz
```

## Deploy anywhere

One Docker image serves both the API and the web app. All it needs is a PostgreSQL database and a few env vars, so it runs on any host (AWS App Runner/ECS, Azure Container Apps, Heroku, Fly, a VM…).

```bash
docker build -t ttmm .
docker run -p 8787:8787 \
  -e DATABASE_URL=postgres://user:pass@host:5432/ttmm \
  -e APP_ORIGIN=https://ttmmapp.tech \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  -e GOOGLE_CLIENT_ID=….apps.googleusercontent.com \
  -e TRUST_PROXY_HOPS=1 \
  ttmm
```

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Any PostgreSQL 14+ (Docker, AWS RDS, Azure, Heroku Postgres, Neon…). |
| `APP_ORIGIN` | The public URL people open, e.g. `https://ttmmapp.tech`. Use HTTPS in production: cookies are marked Secure. |
| `JWT_SECRET` | At least 32 random characters. Changing it signs everyone out. The app refuses to start in production without it. |
| `GOOGLE_CLIENT_ID` | Your OAuth client. Add the app's URL to its **Authorised JavaScript origins** in Google Cloud Console. |
| `TRUST_PROXY_HOPS` | Load balancers in front of the app (usually 1 on managed hosts, 0 on a bare VM). |
| `MIGRATE_ON_START` | `true` in the image: database migrations run on start. |

Checks before going live:

- `GET /healthz` returns `{"ok":true,"db":"up"}` (the image's health check uses it).
- Sign in works on the real domain (its origin is in the Google client).
- Run **one** instance: live updates and rate limits are kept in memory. To scale out, put the host's rate limiting in front and add a shared event bus (e.g. Postgres LISTEN/NOTIFY) first.
- Back up the database: it is the only state. Bill photos are stored in it too (shrunk on the device to ~150–400 KB, at most 4 per expense), so there is no separate file storage to set up.

**On Azure (Azure for Students):** follow [docs/deploy-azure.md](docs/deploy-azure.md). GitHub Actions tests and deploys every push to `main`.

To try the production image locally: `docker compose --profile app up --build`, then open http://localhost:8787 (add that origin to the Google client to sign in there).

## Money rules

- Amounts are integer **paise** everywhere; splits use largest-remainder rounding so shares always add up exactly.
- Mixed bills: each item has its own people and rule; **tax & charges, tip and discount are split equally** among everyone on the bill.
- The API re-checks every expense with the same domain code the app uses.
