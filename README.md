# Andaman Chalo

Plan smarter trips, trusted by real travellers. A travel planning site for the
Indian market, starting with the Andaman Islands: AI itinerary builder, hybrid
search, moderated reviews and traveller stories, and an admin panel.

- **Plan and decisions:** [docs/PHASE-0-PLAN.md](docs/PHASE-0-PLAN.md)
- **Database design:** [docs/DATABASE-SCHEMA.md](docs/DATABASE-SCHEMA.md)
- **Facts still to verify:** [CONTENT_TODO.md](CONTENT_TODO.md)

## Stack

Next.js 16 (App Router, Cache Components) · React 19 · TypeScript (strict) ·
Tailwind CSS 4 + shadcn/ui · Supabase (Postgres, Auth, Storage) · Vitest +
PGlite · deployed on Vercel (primary, Mumbai `bom1`) and Netlify.

## Run it locally

Requires Node.js 22.12 or newer and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The site runs without any keys: features whose
keys are missing (sign-in, AI, analytics, WhatsApp) switch themselves off.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | All tests, including database tests (no Docker needed) |
| `npm run check` | lint + typecheck + tests + build (run before every commit) |
| `npm run db:push` | Apply `supabase/migrations` and `supabase/seed.sql` to the linked Supabase project |
| `npm run db:seed` | Load the typed content seed (`content/seed`) into the database in `DATABASE_URL` |
| `npm run db:grant-admin -- you@example.com` | Make an existing account an admin |
| `npm run db:types` | Regenerate `lib/supabase/database.types.ts` from the migrations |

### How the database tests work

`tests/db` runs every migration inside [PGlite](https://pglite.dev) (Postgres
compiled to WebAssembly) with a small shim for Supabase's roles, `auth.uid()`
and storage tables. The tests then act as anonymous visitors, signed-in users,
moderators, editors and admins to check every row-level security rule,
trigger and RPC. A separate test fails if the generated database types drift
from the migrations.

## Set up Supabase

**Development project:** `andaman-chalo-dev` (project ref `jnhhtjzroegsspafarxz`,
Mumbai, free plan). All migrations and the seed are applied. For a new
environment (for example production), follow the steps below.

1. **Create a project** in the Supabase dashboard, region **South Asia (Mumbai)**.
2. **Link and migrate** (the CLI is a dev dependency):
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```
   ```bash
   npm run db:push
   ```
3. **Environment.** From Project Settings → API, put the URL, the anon
   (publishable) key and the service role key in `.env.local`. From Project
   Settings → Database, put the session-pooler connection string in
   `DATABASE_URL`. Then load the destination seed:
   ```bash
   npm run db:seed
   ```
4. **Auth URLs** (Authentication → URL Configuration): set the Site URL to your
   production domain and add these redirect URLs for each domain you use
   (localhost, production, and a wildcard for preview deploys):
   `https://<domain>/auth/callback` and `https://<domain>/auth/confirm`.
5. **Sign-in email** (Authentication → Emails): paste
   `supabase/templates/magic-link.html` into both the **Magic link** and
   **Confirm signup** templates. It shows the 6-digit code and a sign-in
   link. Set the email OTP length to 6 and expiry to 600 seconds.
6. **Email delivery.** Supabase's built-in mailer is rate-limited and meant for
   testing. Before launch, configure custom SMTP (Authentication → SMTP), for
   example Resend on your own domain.
7. **Google sign-in (optional).** In Google Cloud, create an OAuth client
   (Web application) with the authorised redirect URI
   `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID
   and secret into Authentication → Sign In / Providers → Google, then set
   `NEXT_PUBLIC_AUTH_GOOGLE=true`.
8. **First admin.** Sign in on the site once, then:
   ```bash
   npm run db:grant-admin -- you@example.com
   ```

## Deploy

Set the same environment variables on the host as in `.env.local` (see
`.env.example` for which are secrets). `NEXT_PUBLIC_*` values are built into
the browser bundle, so redeploy after changing them.

- **Vercel:** import the repository. `vercel.json` pins the function region to
  Mumbai (`bom1`). Only the Production environment is indexed by search
  engines; previews send `noindex`.
- **Netlify:** import the repository. `netlify.toml` sets the build and Node
  22; Netlify installs its Next.js runtime automatically. Only the production
  context is indexed.
- **Other hosts:** set `SITE_ENV=production` on the live deployment so it is
  indexable.

## Security

- Row-level security is on for every table; privileged changes go through
  `SECURITY DEFINER` functions that check roles.
- `SUPABASE_SERVICE_ROLE_KEY` is read only in `lib/supabase/admin.ts`, which
  can't be imported into browser code (`server-only`).
- Every response carries a Content-Security-Policy and other security headers
  (`lib/security-headers.ts`). Only the third-party services you configure are
  allowed.
- Sign-in code requests are rate-limited per IP and per email; posting
  quotas for reviews, stories, reports and uploads are enforced in the
  database.
- Inputs are validated on the server with zod; redirects after sign-in only
  accept same-site paths (`safeNextPath`).
