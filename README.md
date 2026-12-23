<div align="center">

<a href="https://ttmmapp.tech"><img src="docs/assets/banner.png" alt="TTMM: Split the bill. Keep the friends." width="100%" /></a>

<br />

<a href="https://ttmmapp.tech">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme-typing-svg.demolab.com?font=Bricolage+Grotesque&weight=700&size=24&duration=3000&pause=900&color=FFC93C&center=true&vCenter=true&width=640&lines=Tu+Tera%2C+Main+Mera.;Split+every+item+your+own+way.;Works+offline.+Syncs+when+you're+back.;Settle+up+with+any+UPI+app." />
    <img src="https://readme-typing-svg.demolab.com?font=Bricolage+Grotesque&weight=700&size=24&duration=3000&pause=900&color=6D4AFF&center=true&vCenter=true&width=640&lines=Tu+Tera%2C+Main+Mera.;Split+every+item+your+own+way.;Works+offline.+Syncs+when+you're+back.;Settle+up+with+any+UPI+app." alt="Tu Tera, Main Mera." />
  </picture>
</a>

**TTMM (Tu Tera, Main Mera)** is a free expense splitter for trips, flats and friends.<br />
Add who had what, and it works out who pays whom. It keeps working with no internet, and you settle up through your own UPI app.

<br />

[![Live app](https://img.shields.io/badge/Live_app-ttmmapp.tech-FFC93C?style=for-the-badge&labelColor=000000)](https://ttmmapp.tech)
[![Architecture](https://img.shields.io/badge/Architecture-A88BFF?style=for-the-badge)](#️-architecture)
[![Run it locally](https://img.shields.io/badge/Run_it_locally-3DDC97?style=for-the-badge)](#-getting-started)

[![Test and deploy](https://github.com/kaustubh-karnik/ttmm/actions/workflows/deploy.yml/badge.svg)](https://github.com/kaustubh-karnik/ttmm/actions/workflows/deploy.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)

<br />

<img src="docs/assets/demo.gif" alt="A tour of TTMM: home, a Goa trip, an itemized hotel lunch and the balances" width="860" />

</div>

---

## 📑 Contents

[Why TTMM](#-why-ttmm) · [Screenshots](#-screenshots) · [Features](#-features) · [Tech stack](#-tech-stack) · [Architecture](#️-architecture) · [Getting started](#-getting-started) · [Environment variables](#-environment-variables) · [Project structure](#-project-structure) · [API](#-api) · [Deployment](#-deployment)

---

## 💡 Why TTMM

Real bills aren't split equally. Three people shared the pizza, two had the beer, and one ordered dessert.

| Hotel lunch, ₹1,305 | Who had it | Kaustubh | Rohan | Aditi | Sneha |
|---|---|--:|--:|--:|--:|
| Pizza, ₹675 | Kaustubh, Rohan, Aditi | ₹225 | ₹225 | ₹225 | |
| Beer × 2, ₹360 | Rohan, Sneha | | ₹180 | | ₹180 |
| Dessert, ₹150 | Kaustubh | ₹150 | | | |
| Tax and charges, ₹120 | Everyone, equally | ₹30 | ₹30 | ₹30 | ₹30 |
| **Share** | | **₹405** | **₹435** | **₹255** | **₹210** |

In TTMM that is **one expense**. Each item has its own people and its own rule, and the shares always add up to the exact paisa.

---

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/home.png" alt="Home screen with the overall balance" /><br /><sub><b>Home</b>: where you stand with everyone</sub></td>
    <td width="50%"><img src="docs/assets/group.png" alt="A trip's expenses grouped by day" /><br /><sub><b>Trip</b>: expenses grouped by day, balances alongside</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/bill.png" alt="An itemized bill" /><br /><sub><b>Itemized bill</b>: who had what, and how each share was worked out</sub></td>
    <td width="50%"><img src="docs/assets/balances.png" alt="Balances and who pays whom" /><br /><sub><b>Balances</b>: who pays whom, in fewer payments</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%"><img src="docs/assets/group-mobile.png" alt="A trip on a phone" /><br /><sub><b>Trip</b> on a phone</sub></td>
    <td width="33%"><img src="docs/assets/bill-mobile.png" alt="An itemized bill on a phone" /><br /><sub><b>Itemized bill</b> on a phone</sub></td>
    <td width="33%"><img src="docs/assets/pay-mobile.png" alt="UPI payment page with a QR code" /><br /><sub><b>Pay page</b>: opens a UPI app, or scan the QR</sub></td>
  </tr>
</table>

<sub>The people, amounts and UPI IDs shown are made up.</sub>

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

**🧾 Splitting**
- Equal, exact, percent, shares or adjustments
- Itemized bills with people and a rule per item
- "Split the rest" for anything you didn't list
- Receipt scan that reads items on your device
- Up to 4 bill photos, with location data removed

</td>
<td width="50%" valign="top">

**🏖️ Groups and trips**
- Trips, homes, couples or anything else
- Invite by link or QR code
- Add friends by name before they join
- Trip days with daily totals
- Comments and an activity feed

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💸 Settling up**
- Pay through any UPI app, by link or QR
- Simplify debts, so fewer payments are needed
- Record UPI, cash or other payments
- Share bills and reminders on WhatsApp
- Export a group as a spreadsheet (CSV)

</td>
<td width="50%" valign="top">

**📶 Anywhere**
- Add and edit offline once you've signed in
- Changes sync when you're back online
- Live updates between devices
- Installs on phones and computers
- Layouts for phones, tablets and laptops

</td>
</tr>
</table>

> [!NOTE]
> TTMM never touches your money. Payments happen in your own UPI app, and you mark them as paid afterwards.

**The look:** a neobrutalist "Bill Stub" design with thick borders, hard shadows and torn receipt edges. The thinking behind it is in [docs/design.md](docs/design.md), and the living style guide is at `/design`.

---

## 🧰 Tech stack

<div align="center">

[![Tech stack](https://skillicons.dev/icons?i=ts,react,vite,tailwind,nodejs,postgres,docker,githubactions,azure,vitest)](https://skillicons.dev)

</div>

| Layer | Built with |
|---|---|
| **Web app** | React 19, Vite 6, Tailwind CSS 4, React Router 7, [neobrutalism.dev](https://www.neobrutalism.dev) components |
| **Offline** | Dexie (IndexedDB), a service worker through `vite-plugin-pwa` |
| **Receipt scan** | Tesseract.js, running in the browser |
| **API** | Hono on Node.js, Zod validation, Server-Sent Events |
| **Data** | PostgreSQL, Drizzle ORM |
| **Sign-in** | Google, with the app's own rotating sessions |
| **Tests** | Vitest, with PGlite as an in-process Postgres |
| **Hosting** | One Docker image on Azure Container Apps, deployed by GitHub Actions |

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Device["Your device"]
    UI["React app"] <--> DB[("IndexedDB")]
    DB <--> Sync["Sync engine"]
  end
  subgraph Server["One container"]
    API["Hono API"]
  end
  Sync -- "push changes" --> API
  API -- "pull changes" --> Sync
  API -. "live signal (SSE)" .-> Sync
  API <--> PG[("PostgreSQL")]
  Domain["packages/domain<br/>money rules"] -.-> UI
  Domain -.-> API
```

- **Local first.** The app reads and writes a database on your device, so it doesn't wait for the network. Each change also joins a queue that is sent when you're online.
- **One set of money rules.** The app and the API share `packages/domain`. The API checks every expense again with the same code.
- **Whole paise only.** Amounts are integers, and leftover paise are shared out so the total always matches.
- **Simple conflicts.** If two people edit the same expense, the last write wins. Deletes are synced too, so nothing comes back.
- **Locked-down sessions.** 15-minute access tokens, refresh tokens that change on every use, httpOnly cookies, rate limits, and group membership checks on synced data.

---

## 🚀 Getting started

**You need:** Node.js 20 or newer, Docker (for the local database), and a free [Google OAuth client ID](https://console.cloud.google.com/apis/credentials) to sign in.

```bash
git clone https://github.com/kaustubh-karnik/ttmm.git
cd ttmm
npm install

cp .env.example apps/api/.env        # then add your GOOGLE_CLIENT_ID
docker compose up -d db
npm run db:migrate -w @ttmm/api
```

Start the API and the web app in two terminals:

```bash
npm run dev:api                      # http://localhost:8787/healthz
```

```bash
npm run dev:web                      # http://localhost:5173
```

> [!TIP]
> Add `http://localhost:5173` to your Google client's **Authorised JavaScript origins**, or sign-in won't work locally.

| Command | What it does |
|---|---|
| `npm test` | Runs the money engine and API tests (no Docker needed) |
| `npm run dev:web` | Starts the web app |
| `npm run dev:api` | Starts the API |
| `npm run build -w @ttmm/web` | Builds the web app for production |
| `docker compose --profile app up --build` | Runs the production image at http://localhost:8787 |

---

## 🔐 Environment variables

| Variable | Required | What it is |
|---|:-:|---|
| `DATABASE_URL` | ✅ | Any PostgreSQL 14+ database |
| `APP_ORIGIN` | ✅ | The public URL people open. Use HTTPS in production, because cookies are marked Secure |
| `JWT_SECRET` | ✅ | At least 32 random characters. Changing it signs everyone out |
| `GOOGLE_CLIENT_ID` | ✅ | Your Google OAuth client. Add the app's URL to its authorised origins |
| `TRUST_PROXY_HOPS` | ➖ | Load balancers in front of the app: usually 1 on managed hosts, 0 on a bare VM |
| `MIGRATE_ON_START` | ➖ | Runs database migrations on start. Already `true` in the Docker image |

---

## 📁 Project structure

```
ttmm/
├── apps/
│   ├── web/            React PWA: screens, offline database, sync engine
│   └── api/            Hono API: sign-in, sync, photos, database migrations
├── packages/
│   └── domain/         Money engine: splits, balances, trips, UPI, receipt parsing
├── docs/               Design notes, Azure guide, images
├── .github/workflows/  Test and deploy
├── docker-compose.yml  Local database, or the whole app
└── Dockerfile          One image for the API and the web app
```

---

## 🔌 API

<details>
<summary><b>See the routes</b></summary>

<br />

| Route | What it does |
|---|---|
| `GET /healthz` | Checks the server and database |
| `GET /api/version` | Shows the running version |
| `GET /api/auth/config` | Gives the web app its Google client ID |
| `POST /api/auth/google` | Signs in with a Google ID token |
| `POST /api/auth/refresh` · `logout` | Renews or ends a session |
| `GET` · `PATCH` · `DELETE /api/me` | Reads, updates or deletes your account |
| `GET /api/groups/invite/:code` | Previews an invite |
| `POST /api/groups/join/:code` | Joins a group |
| `POST /api/sync/push` | Sends local changes |
| `GET /api/sync/pull?cursor=` | Gets changes since the last sync |
| `GET /api/sync/events` | Signals new changes (SSE) |
| `/api/photos/:id` | Uploads, reads or deletes a bill photo |

</details>

---

## ☁️ Deployment

TTMM needs one container and one PostgreSQL database, so it runs on any host that takes a Docker image.

```bash
docker build -t ttmm .
docker run -p 8787:8787 \
  -e DATABASE_URL=postgres://user:pass@host:5432/ttmm \
  -e APP_ORIGIN=https://your-domain.com \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  -e GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com \
  -e TRUST_PROXY_HOPS=1 \
  ttmm
```

The live app runs on **Azure Container Apps**. Every push to `main` is tested, built and deployed by GitHub Actions, with no cloud password stored in GitHub. The full setup is in [docs/deploy-azure.md](docs/deploy-azure.md).

Before going live:

- `GET /healthz` should return `{"ok":true,"db":"up"}`.
- Add your domain to the Google client's authorised origins.
- Run **one instance**. Live updates and rate limits are kept in memory, so scaling out needs a shared event bus first.
- Back up the database. It holds everything, including bill photos (usually 150–400 KB each).

---

<div align="center">

**[Open TTMM](https://ttmmapp.tech)**

Built by [**Kaustubh Karnik**](https://github.com/kaustubh-karnik)

<img src="https://capsule-render.vercel.app/api?type=waving&color=FFC93C&height=90&section=footer" alt="" width="100%" />

</div>
