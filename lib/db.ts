import "server-only";
import type { Collection, CordColor, Order, OrderEvent, OrderStatus, Payment, Post, PostCategory, Product } from "./data";

// Server-side access to Supabase over HTTPS (PostgREST + Storage) with the service role key.
// The key bypasses row level security, so this module must never be imported by client code.

const BASE = process.env.SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
export const PHOTO_BUCKET = "product-photos";

function headers(extra: Record<string, string> = {}) {
  return { apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra };
}

export class DbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

async function rest<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
  const { prefer, ...rest } = init;
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    ...rest,
    cache: "no-store",
    headers: headers({
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    let code: string | undefined;
    try {
      const j = JSON.parse(text);
      msg = j.message ?? text;
      code = j.code;
    } catch {}
    throw new DbError(msg, code);
  }
  return (text ? JSON.parse(text) : null) as T;
}

// ---------- formatting ----------

const MANILA = "Asia/Manila";

function placedLabel(iso: string) {
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: MANILA });
  const time = d.toLocaleTimeString("en-US", { timeZone: MANILA, hour: "numeric", minute: "2-digit" });
  const now = new Date();
  if (day(d) === day(now)) return `Today, ${time}`;
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${time}`;
  const sameYear = d.toLocaleDateString("en-US", { timeZone: MANILA, year: "numeric" }) === now.toLocaleDateString("en-US", { timeZone: MANILA, year: "numeric" });
  return d.toLocaleDateString("en-US", { timeZone: MANILA, month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }) + `, ${time}`;
}

function postDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: MANILA, month: "short", day: "numeric" }) : "Not published";
}

// ---------- collections ----------

export async function listCollections(): Promise<Collection[]> {
  return rest<Collection[]>("collections?select=id,name,subtitle,shown&order=sort.asc,created_at.asc");
}

export async function createCollection(c: { name: string; subtitle: string }): Promise<Collection> {
  const id = `${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "collection"}-${Date.now().toString(36)}`;
  const [last] = await rest<{ sort: number }[]>("collections?select=sort&order=sort.desc&limit=1");
  const [row] = await rest<Collection[]>("collections?select=id,name,subtitle,shown", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({ id, name: c.name, subtitle: c.subtitle, sort: (last?.sort ?? 0) + 1 }),
  });
  return row;
}

export async function updateCollection(id: string, patch: { name?: string; subtitle?: string; shown?: boolean }): Promise<Collection> {
  const [row] = await rest<Collection[]>(`collections?id=eq.${encodeURIComponent(id)}&select=id,name,subtitle,shown`, {
    method: "PATCH",
    prefer: "return=representation",
    body: JSON.stringify(patch),
  });
  if (!row) throw new DbError("Collection not found");
  return row;
}

/** Deletes a collection. Its listings move to no collection (and are switched off if the
 *  collection was hidden). Returns how many listings were moved. */
export async function deleteCollection(id: string) {
  return rest<number>("rpc/delete_collection", { method: "POST", body: JSON.stringify({ p_id: id }) });
}

// ---------- cord colors ----------

export async function listCordColors(): Promise<CordColor[]> {
  return rest<CordColor[]>("cord_colors?select=id,name,hex&order=sort.asc,created_at.asc");
}

export async function addCordColor(c: { name: string; hex: string }): Promise<CordColor> {
  const [last] = await rest<{ sort: number }[]>("cord_colors?select=sort&order=sort.desc&limit=1");
  const [row] = await rest<CordColor[]>("cord_colors?select=id,name,hex", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({ name: c.name, hex: c.hex, sort: (last?.sort ?? 0) + 1 }),
  });
  return row;
}

/** Removes a swatch from the palette. Listings that use the color keep it. */
export async function deleteCordColor(id: string) {
  await rest(`cord_colors?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---------- products ----------

type ProductRow = Omit<Product, "collectionId"> & { collection_id: string | null; sort: number };

const toProduct = ({ id, collection_id, name, hex, tint, price, stock, shown, description, image }: ProductRow): Product => ({
  id, collectionId: collection_id ?? null, name, hex, tint, price, stock, shown, description, image,
});

/** Product fields as database columns (collectionId -> collection_id). */
function toRow<T extends Partial<Product>>({ collectionId, ...rest }: T) {
  return collectionId === undefined ? rest : { ...rest, collection_id: collectionId || null };
}

/** All listings, or with onlyShown just what shoppers can see and buy: switched on, and not in a
 *  collection that's hidden from the shop. */
export async function listProducts(opts: { onlyShown?: boolean } = {}) {
  if (!opts.onlyShown) {
    return (await rest<ProductRow[]>("products?select=*&order=sort.asc,created_at.asc")).map(toProduct);
  }
  const [rows, hidden] = await Promise.all([
    rest<ProductRow[]>("products?select=*&shown=eq.true&order=sort.asc,created_at.asc"),
    rest<{ id: string }[]>("collections?select=id&shown=eq.false"),
  ]);
  const hiddenIds = new Set(hidden.map((c) => c.id));
  return rows.filter((r) => !r.collection_id || !hiddenIds.has(r.collection_id)).map(toProduct);
}

export async function createProduct(p: Omit<Product, "id">) {
  const id = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shellie"}-${Date.now().toString(36)}`;
  const [last] = await rest<{ sort: number }[]>("products?select=sort&order=sort.desc&limit=1");
  const [row] = await rest<ProductRow[]>("products", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({ ...toRow(p), id, sort: (last?.sort ?? 0) + 1 }),
  });
  return toProduct(row);
}

export async function updateProduct(id: string, patch: Partial<Omit<Product, "id">>) {
  const [row] = await rest<ProductRow[]>(`products?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: JSON.stringify(toRow(patch)),
  });
  if (!row) throw new DbError("Listing not found");
  return toProduct(row);
}

export async function deleteProduct(id: string) {
  await rest(`products?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Uploads a listing photo and returns its public URL. */
export async function uploadProductPhoto(productId: string, file: File) {
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${productId}/${Date.now().toString(36)}.${ext}`;
  const res = await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: "POST",
    headers: headers({ "Content-Type": file.type, "x-upsert": "true", "Cache-Control": "31536000" }),
    body: Buffer.from(await file.arrayBuffer()),
  });
  if (!res.ok) throw new DbError(`Photo upload failed (${res.status})`);
  return `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
}

// ---------- homepage hero photo ----------
// Kept as a file in the photo bucket (site/hero-<time>.<ext>) rather than a table row: the newest
// file is the current photo, and replacing it removes the older ones.

const HERO_DIR = "site";

async function listHeroFiles(): Promise<string[]> {
  const res = await fetch(`${BASE}/storage/v1/object/list/${PHOTO_BUCKET}`, {
    method: "POST",
    cache: "no-store",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefix: HERO_DIR, search: "hero-", limit: 20, sortBy: { column: "created_at", order: "desc" } }),
  });
  if (!res.ok) throw new DbError(`Couldn't list homepage photos (${res.status})`);
  const rows = (await res.json()) as { name: string; id: string | null }[];
  return rows.filter((r) => r.id && r.name.startsWith("hero-")).map((r) => `${HERO_DIR}/${r.name}`);
}

async function deleteObjects(paths: string[]) {
  if (!paths.length) return;
  await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}`, {
    method: "DELETE",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => {});
}

/** The uploaded homepage hero photo, or null when none is set (or storage can't be reached). */
export async function getHeroImage(): Promise<string | null> {
  try {
    const [newest] = await listHeroFiles();
    return newest ? `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/${newest}` : null;
  } catch {
    return null;
  }
}

/** Uploads a new homepage hero photo, removes the previous one, and returns the new public URL. */
export async function setHeroImage(file: File) {
  const before = await listHeroFiles().catch(() => [] as string[]);
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${HERO_DIR}/hero-${Date.now().toString(36)}.${ext}`;
  const res = await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: "POST",
    headers: headers({ "Content-Type": file.type, "Cache-Control": "31536000" }),
    body: Buffer.from(await file.arrayBuffer()),
  });
  if (!res.ok) throw new DbError(`Photo upload failed (${res.status})`);
  await deleteObjects(before);
  return `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
}

/** Removes the homepage hero photo, so the homepage falls back to a listing photo. */
export async function removeHeroImage() {
  await deleteObjects(await listHeroFiles());
}

/** Removes a photo we stored, if the URL points into our bucket. Failures are ignored. */
export async function removeProductPhoto(url: string | null | undefined) {
  const prefix = `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/`;
  if (!url?.startsWith(prefix)) return;
  await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}`, {
    method: "DELETE",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: [url.slice(prefix.length)] }),
  }).catch(() => {});
}

// ---------- orders ----------

type OrderRow = Omit<Order, "email" | "placed" | "placedAt"> & { user_email: string; created_at: string };

const toOrder = ({ user_email, created_at, ...o }: OrderRow): Order => ({ ...o, email: user_email, placed: placedLabel(created_at), placedAt: created_at });

export async function listOrders() {
  return (await rest<OrderRow[]>("orders?select=*&order=created_at.desc")).map(toOrder);
}

export async function listOrdersFor(email: string) {
  const rows = await rest<OrderRow[]>(`orders?select=*&user_email=eq.${encodeURIComponent(email.toLowerCase())}&order=created_at.desc`);
  return rows.map(toOrder);
}

/** The details from this shopper's most recent order, to prefill checkout. */
export async function lastShippingFor(email: string) {
  const [row] = await rest<Pick<OrderRow, "name" | "phone" | "city" | "address" | "payment">[]>(
    `orders?select=name,phone,city,address,payment&user_email=eq.${encodeURIComponent(email.toLowerCase())}&order=created_at.desc&limit=1`,
  );
  return row ?? null;
}

/** Changes an order's status and records who did it in the order's history.
 *  Cancelling puts its items back in stock. */
export async function setOrderStatus(id: string, status: OrderStatus, by: string) {
  const [row] = await rest<OrderRow[]>("rpc/change_order_status", {
    method: "POST",
    body: JSON.stringify({ p_id: id, p_status: status, p_by: by }),
  });
  if (!row) throw new DbError("Order not found");
  return toOrder(row);
}

/** An order's recorded changes, oldest first. */
export async function listOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const rows = await rest<{ id: number; at: string; by_email: string; kind: "status"; from_status: OrderStatus | null; to_status: OrderStatus | null }[]>(
    `order_events?select=id,at,by_email,kind,from_status,to_status&order_id=eq.${encodeURIComponent(orderId)}&order=at.asc,id.asc`,
  );
  return rows.map((r) => ({ id: r.id, at: r.at, by: r.by_email, kind: r.kind, from: r.from_status, to: r.to_status }));
}

export type NewOrder = {
  email: string;
  name: string;
  phone: string;
  city: string;
  address: string;
  payment: Payment;
  note: string;
  items: { productId: string; qty: number }[];
};

/** Places the order atomically in the database (stock check + decrement). Returns the order number. */
export async function placeOrder(o: NewOrder) {
  return rest<string>("rpc/place_order", {
    method: "POST",
    body: JSON.stringify({
      p_email: o.email,
      p_name: o.name,
      p_phone: o.phone,
      p_city: o.city,
      p_address: o.address,
      p_payment: o.payment,
      p_note: o.note,
      p_items: o.items,
    }),
  });
}

// ---------- posts ----------

type PostRow = Omit<Post, "date"> & { published_at: string | null; created_at: string };

const toPost = ({ id, title, category, status, body, published_at }: PostRow): Post => ({ id, title, category, status, body, date: postDate(published_at) });

export async function listPosts(opts: { onlyPublished?: boolean } = {}) {
  const rows = opts.onlyPublished
    ? await rest<PostRow[]>("posts?select=*&status=eq.published&order=published_at.desc")
    : await rest<PostRow[]>("posts?select=*&order=status.asc,published_at.desc.nullsfirst,created_at.desc");
  return rows.map(toPost);
}

export async function savePost(p: { id?: string; title: string; category: PostCategory; body: string; status: "published" | "draft" }) {
  // Editing a post that's already live keeps its original date.
  let publishedAt: string | null = null;
  if (p.status === "published" && p.id) {
    const [cur] = await rest<{ published_at: string | null }[]>(`posts?select=published_at&id=eq.${encodeURIComponent(p.id)}`);
    publishedAt = cur?.published_at ?? null;
  }
  const body = {
    title: p.title,
    category: p.category,
    body: p.body,
    status: p.status,
    published_at: p.status === "published" ? (publishedAt ?? new Date().toISOString()) : null,
  };
  const [row] = p.id
    ? await rest<PostRow[]>(`posts?id=eq.${encodeURIComponent(p.id)}`, { method: "PATCH", prefer: "return=representation", body: JSON.stringify(body) })
    : await rest<PostRow[]>("posts", { method: "POST", prefer: "return=representation", body: JSON.stringify(body) });
  if (!row) throw new DbError("Post not found");
  return toPost(row);
}

export async function deletePost(id: string) {
  await rest(`posts?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---------- staff ----------

export type StaffMember = { email: string; addedBy: string; addedAt: string };

export async function listStaff(): Promise<StaffMember[]> {
  const rows = await rest<{ email: string; added_by: string; created_at: string }[]>("staff?select=*&order=created_at.asc");
  return rows.map((r) => ({ email: r.email, addedBy: r.added_by, addedAt: r.created_at }));
}

export async function isStaff(email: string) {
  const rows = await rest<{ email: string }[]>(`staff?select=email&email=eq.${encodeURIComponent(email.toLowerCase())}`);
  return rows.length > 0;
}

/** Adds a staff account. Adding someone who's already staff is a no-op. */
export async function addStaff(email: string, addedBy: string) {
  await rest("staff?on_conflict=email", {
    method: "POST",
    prefer: "resolution=ignore-duplicates",
    body: JSON.stringify({ email: email.toLowerCase(), added_by: addedBy }),
  });
}

export async function removeStaff(email: string) {
  await rest(`staff?email=eq.${encodeURIComponent(email.toLowerCase())}`, { method: "DELETE" });
}
