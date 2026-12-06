// Applies db/schema.sql (idempotent) using the direct Postgres connection.
// Runs automatically in the Vercel build (see "build" in package.json). Locally it's skipped
// unless you pass --force, e.g. `npm run db:migrate -- --force`.
import { readFileSync } from "node:fs";
import postgres from "postgres";

const force = process.argv.includes("--force");
if (!process.env.VERCEL && !force) {
  console.log("db:migrate: not on Vercel, skipping (use --force to run locally).");
  process.exit(0);
}

const raw = process.env.POSTGRES_URL_NON_POOLING;
if (!raw) {
  console.error("db:migrate: POSTGRES_URL_NON_POOLING is not set.");
  process.exit(1);
}
const url = new URL(raw);
url.search = "";

const sql = postgres(url.toString(), { ssl: "require", max: 1, connect_timeout: 20, onnotice: () => {} });
try {
  const [{ hadStaff }] = await sql`select to_regclass('public.staff') is not null as "hadStaff"`;
  await sql.unsafe(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  // One time only, in the build that first creates the staff table: copy in whoever is on
  // ADMIN_EMAILS at that moment, so everyone who had admin access before roles existed keeps
  // access (as staff) after ADMIN_EMAILS is narrowed to the owners.
  const legacy = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!hadStaff && legacy.length) {
    await sql`insert into staff ${sql(legacy.map((email) => ({ email, added_by: "ADMIN_EMAILS (before roles)" })))} on conflict (email) do nothing`;
    console.log(`db:migrate: seeded staff with ${legacy.length} account(s) from ADMIN_EMAILS.`);
  }

  const [c] = await sql`select (select count(*) from products)::int as products, (select count(*) from posts)::int as posts, (select count(*) from orders)::int as orders, (select count(*) from staff)::int as staff, (select count(*) from collections)::int as collections, (select count(*) from products where collection_id is null)::int as unfiled, (select count(*) from order_events)::int as events, (select count(*) from cord_colors)::int as colors`;
  console.log(`db:migrate: schema applied. products=${c.products} posts=${c.posts} orders=${c.orders} staff=${c.staff} collections=${c.collections} products_without_collection=${c.unfiled} order_events=${c.events} cord_colors=${c.colors}`);
} finally {
  await sql.end({ timeout: 5 });
}
