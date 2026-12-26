# Nebraska Property Tax Credit

Helps Nebraska homeowners, and the CPAs who work for them, claim property tax credits that are still open.

_A portfolio project. It is complete enough to run and test, but it is not a live service, and the people in it are made up._

![Start page with the credit calculator](docs/images/landing.png)

![The phone app](docs/images/phone.png)

<details><summary>More screens</summary>

![A claim with its next steps](docs/images/claim.png)

![The CPA workspace](docs/images/cpa.png)

</details>

The rules changed after the first version of this project. The school district part of the credit has been taken off the tax bill automatically since tax year 2024. What people can still claim is the 2023 credit (for most people until about April 2027), the community college credit, and the homestead exemption. Read [docs/rules-2026.md](docs/rules-2026.md) before changing any number.

## What it does

- Free estimate for tax years 2022 to 2026, with the claim deadline and the source for each rate
- Homestead exemption check for all 93 counties: likely, unlikely, or what is missing
- Reads a photo of a property tax statement and fills in the numbers for the person to check
- Fills the state's own Form PTC or PTCX as a PDF, ready to sign and mail
- Follows each claim from draft to paid, with deadline reminders by email or text
- CPA workspace: clients, CSV import with an error report, batch forms in one ZIP
- Checkout per form or per year for CPAs, through Stripe or a test mode
- Admin overview of claims and activity; people can download or delete their data

## What was hard

- **The rules moved under the product.** Part of the credit became automatic in 2024. Rates, deadlines and forms are therefore stored per tax year with their source, and the site says plainly when there is nothing to claim.
- **The state's own PDF.** Forms are filled in the official file, a different one for each year, and the result is tested by reading the fields back.
- **Photo to numbers.** Text recognition suggests amounts from a tax statement. Nothing is used until the person confirms it.

## Try it

You need Docker. Copy `.env.example` to `.env`, fill in the first three values, then

```bash
docker compose up --build            # http://localhost:8081
docker compose run --rm seed         # demo accounts, for the one-click buttons
```

Open http://localhost:8081 and pick a demo account on the start page. Texts, emails and payments are simulated.

Or everything in one container, with data that starts fresh each time:

```bash
docker build -f demo/Dockerfile -t demo . && docker run --rm -p 8080:8080 demo
```

The same container can run as a public demo:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/amitavrchy/nebraska-property-tax-credit)

## How it fits together

```mermaid
flowchart LR
  P[Phone app<br>Flutter] --> A
  W[Website<br>React] --> A[API<br>NestJS]
  A --> R[Rules per tax year<br>no database code]
  A --> F[Fill the state's PDF]
  A --> D[(PostgreSQL)]
  A --> S[(Encrypted files<br>disk or S3)]
```

| Folder | What | Built with |
|---|---|---|
| [backend](backend) | API on port 3001 | NestJS, Prisma, PostgreSQL |
| [frontend](frontend) | Website | React, Vite |
| [mobile](mobile) | Android and iPhone app | Flutter, Riverpod |
| [docs](docs) | Rules, with sources | |
| [demo](demo) | Everything in one container | nginx, PostgreSQL |

In the backend, `src/rules` holds the law and has no database code. `src/modules` holds this product's features. `src/platform` holds sign-in, encryption, files, messages, audit log and errors, and is shared with two sister projects, [80 Hours](https://github.com/amitavrchy/medicaid-hours) and [Cattle Tag Records](https://github.com/amitavrchy/cattle-tag), so a fix there belongs in all three. In the website and phone app the shared part is the `kit` folder.

## Work on it

```bash
cd backend && npm ci && cp .env.example .env    # then fill in JWT_SECRET and DATA_KEY
npm run db:migrate && npm run db:seed && npm run start:dev
cd frontend && npm ci && npm run dev
cd mobile && flutter pub get && flutter run --dart-define=API_URL=http://10.0.2.2:3001
```

The backend needs PostgreSQL 16 or newer. `10.0.2.2` is this computer as seen from the Android emulator. A release build of the phone app needs an `https` address in `API_URL`.

### Tests

```bash
cd backend && npm test       # rules and API; needs an empty database, see test/env.js
cd frontend && npm test
cd mobile && flutter analyze && flutter test
cd mobile && flutter test integration_test    # on an emulator, with the API and demo data running
```

GitHub runs the first three, builds the Docker images and the Android app, and checks the demo container on every push ([ci.yml](.github/workflows/ci.yml)).

## Settings

The API checks its settings when it starts and stops with a clear message if one is wrong. [backend/.env.example](backend/.env.example) lists them all.

| Name | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL address |
| `JWT_SECRET` | Signs sign-in tokens |
| `DATA_KEY` | Encrypts personal data and files. **If it is lost, they cannot be read again** |
| `CORS_ORIGINS` | Website addresses that may call the API. Not needed when both share one address |
| `PUBLIC_API_URL`, `PUBLIC_WEB_URL` | Used in links and emails |
| `FILE_DIR` | Where encrypted files are kept |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Optional. Keeps files in S3-compatible storage instead |
| `DEMO` | `true` opens the made-up accounts to every visitor. It refuses to start beside Stripe, Twilio or Resend keys |
| `JOBS_ENABLED` | Reminders and daily jobs |
| `TRUST_PROXY` | `true` only behind one reverse proxy |
| `TWILIO_*` | Text messages. Without them, texts are only recorded |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email. Without them, emails are only recorded |
| `FILING_FEE_CENTS`, `CPA_PLAN_CENTS` | Prices. The defaults are placeholders, not decided prices |
| `PAYMENTS` | `simulated` or `stripe`. Production refuses `simulated`, except with `DEMO=true` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Needed when `PAYMENTS=stripe` |

## API

All paths start with `/v1`. In development the full description is at http://localhost:3001/docs. There is also `/auth/*` and `/team`, plus `/health` and `/ready` without `/v1`.

| Area | Paths |
|---|---|
| Demo | `GET /demo`, `POST /demo` |
| Rules and estimates | `GET /rules`, `GET /counties`, `POST /estimates`, `POST /homestead/screen` |
| Claims | `/filings`, `/filings/:id`, `/filings/:id/form`, `/filings/:id/status`, `/filings/:id/checkout` |
| Properties and documents | `/properties`, `/documents` |
| CPA | `/cpa/summary`, `/cpa/clients`, `/cpa/import`, `/cpa/forms`, `/cpa/plan/checkout` |
| Payments | `/payments/:id/simulate`, `/payments/webhook` |
| Account | `/account/export`, `/account/delete` |
| Admin | `/admin/overview`, `/admin/filings`, `/admin/audit` |

Roles: `HOMEOWNER`, `CPA`, `SYSTEM_ADMIN`. Errors look like `{ "error": { "code", "message", "details", "requestId" } }`.

## Putting it online

1. Run the Docker images behind something that handles HTTPS, with `NODE_ENV=production`. The API then sends sign-in cookies over HTTPS only.
2. Behind a second proxy (a load balancer, for example), rate limits see the proxy's address. Set nginx's `real_ip` options for it in [frontend/nginx.conf](frontend/nginx.conf).
3. In Stripe, point a webhook at `/v1/payments/webhook` with `checkout.session.completed`.
4. `scripts/backup.sh` saves the database and files, and `scripts/restore.sh` puts them back. Keep `DATA_KEY` somewhere else: without it a backup cannot be read.
5. For a public demo, use the container in [demo](demo). It takes no keys, holds only made-up people, and starts with fresh data each time.
6. To go back to an older version, start the older image. Migrations so far only add columns and tables, so older code keeps working.

## Known limits

- The state has no public way to send Form PTCX electronically that we could find. The owner prints, signs and mails it.
- No address search for parcels. The app links to the state's look-up tool and reads statement photos.
- Statement reading was tested with sample images, not with real phone photos of every county's layout. Text is read from photos only, not from PDF statements.
- The CPA plan is a one-time yearly payment and does not renew by itself.
- A Nebraska tax professional has not reviewed the forms yet.
- Stripe, Twilio and Resend were tested against stand-ins, not real accounts.
- Uploaded files are not scanned for viruses.
- No error tracking service. The About page explains what happens to data, but there is no legal privacy policy or terms.
- The phone app is signed with a test key and is not in any app store.
