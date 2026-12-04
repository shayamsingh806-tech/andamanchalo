/**
 * Database helper for a hosted Supabase project (uses DATABASE_URL, i.e. the
 * Postgres connection string from Supabase > Project Settings > Database).
 *
 *   npm run db:seed                     base settings/taxonomy + typed content seed (drafts)
 *   npm run db:seed -- --publish        ...and publish the seeded drafts (dev/preview only)
 *   npm run db:grant-admin -- you@x.com make an existing account an admin
 *
 * Both commands are idempotent. Schema changes go through migrations
 * (`npx supabase db push`), never through this script.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { seedContent } from "../content/seed";

const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
    process.exit(1);
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  return postgres(url, { ssl: local ? false : "require", max: 1, onnotice: () => {} });
}

async function seed(publish: boolean) {
  // Seeded content is full of TODO-VERIFY placeholders: never publish it on
  // a production deployment. Editors publish reviewed pages from the admin.
  if (publish && (process.env.VERCEL_ENV === "production" || process.env.CONTEXT === "production")) {
    console.error("Refusing to publish seed content in a production environment.");
    process.exit(1);
  }
  const sql = connect();
  try {
    await sql.unsafe(readFileSync(path.join(root, "supabase/seed.sql"), "utf8"));
    const report = await seedContent((query, params) => sql.unsafe(query, (params ?? []) as never[]), { publish });
    console.log("Base seed applied.");
    for (const [entity, r] of Object.entries(report)) {
      if (typeof r === "object") console.log(`${entity}: ${r.inserted} inserted, ${r.existing} already present.`);
    }
    if (publish) console.log(`Published ${report.published} draft rows.`);
  } finally {
    await sql.end();
  }
}

async function grantAdmin(email: string | undefined) {
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run db:grant-admin -- you@example.com");
    process.exit(1);
  }
  const sql = connect();
  try {
    const users = await sql`select id from auth.users where lower(email) = lower(${email})`;
    if (users.length === 0) {
      console.error(`No account for ${email}. Sign in on the site once, then run this again.`);
      process.exitCode = 1;
      return;
    }
    await sql`
      insert into public.user_roles (user_id, role)
      values (${users[0]!.id}, 'admin')
      on conflict do nothing`;
    console.log(`${email} is now an admin.`);
  } finally {
    await sql.end();
  }
}

const [command, arg] = process.argv.slice(2);
switch (command) {
  case "seed":
    await seed(process.argv.includes("--publish"));
    break;
  case "grant-admin":
    await grantAdmin(arg);
    break;
  default:
    console.error("Commands: seed | grant-admin <email>");
    process.exit(1);
}
