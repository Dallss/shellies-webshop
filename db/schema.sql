-- Perle & Co. shop schema. Safe to run more than once (npm run db:migrate).
--
-- The app talks to Postgres directly from the server as the owner role. Row level security is
-- switched on with no policies so Supabase's public REST API (anon key) can't read or write these
-- tables; the owner role bypasses RLS.

create table if not exists products (
  id          text primary key,
  name        text not null,
  hex         text not null,
  tint        text not null,
  price       integer not null check (price >= 0),
  stock       integer not null default 0 check (stock >= 0),
  shown       boolean not null default false,
  description text not null default '',
  image       text,
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Collections group listings in the shop (e.g. "Signature Collection · Original edition").
-- Added after launch: every listing that existed before collections belongs to 'signature'.
create table if not exists collections (
  id          text primary key,
  name        text not null,
  subtitle    text not null default '',
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Only when there are no collections at all, so a collection an admin deleted doesn't come back.
insert into collections (id, name, subtitle, sort)
select 'signature', 'Signature Collection', 'The original edition', 1
where not exists (select 1 from collections);

-- Hide a whole collection from the shop without touching its listings' own Show switches.
-- Existing collections stay visible (default true).
alter table collections add column if not exists shown boolean not null default true;

-- A collection can't be deleted while it still has listings (on delete restrict).
alter table products add column if not exists collection_id text references collections (id) on delete restrict;

-- Cord colors: the palette of swatches admins pick from when editing a listing.
-- Listings store their own hex, so removing a color from the palette never changes a listing.
-- Created and seeded with the original swatches in one step, so a color an admin removed
-- doesn't come back on the next deploy.
do $$
begin
  if to_regclass('public.cord_colors') is null then
    create table cord_colors (
      id         text primary key default ('c-' || substr(md5(random()::text), 1, 10)),
      name       text not null check (length(name) between 1 and 40),
      hex        text not null unique check (hex ~ '^#[0-9A-F]{6}$'),
      sort       integer not null default 0,
      created_at timestamptz not null default now()
    );
    insert into cord_colors (name, hex, sort) values
      ('Honey brown',  '#94693A', 1),
      ('Magenta',      '#D500B4', 2),
      ('Periwinkle',   '#4F74C4', 3),
      ('Sunny yellow', '#F9C95E', 4),
      ('Black',        '#1C1C1E', 5),
      ('Cream',        '#EFEBE3', 6),
      ('Lilac',        '#C985DB', 7),
      ('Lime',         '#9BDB4C', 8);
  end if;
end
$$;

create sequence if not exists order_number start 1001;

create table if not exists orders (
  id          text primary key default ('PC-' || nextval('order_number')),
  user_email  text not null,
  name        text not null,
  phone       text not null,
  city        text not null,
  address     text not null,
  payment     text not null check (payment in ('GCash', 'Cash on delivery')),
  status      text not null default 'new'
              check (status in ('new', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled')),
  note        text not null default '',
  -- Snapshot of what was bought, so later price or name changes don't rewrite old orders:
  -- [{ "productId": "tide", "name": "Tide", "hex": "#4C8EF0", "price": 149, "qty": 1 }]
  items       jsonb not null,
  total       integer not null,
  created_at  timestamptz not null default now()
);
create index if not exists orders_user_email_idx on orders (user_email, created_at desc);
create index if not exists orders_created_idx on orders (created_at desc);

-- Order history: one row per change to an order, written in the same transaction as the change
-- (see change_order_status). Rows are only ever added. Tracking started Dec 6, 2026; changes
-- before that weren't recorded. "Placed" isn't stored here: it's orders.created_at.
create table if not exists order_events (
  id          bigint generated always as identity primary key,
  order_id    text not null references orders (id) on delete cascade,
  at          timestamptz not null default now(),
  by_email    text not null default '',
  kind        text not null check (kind in ('status')),
  from_status text,
  to_status   text,
  details     jsonb not null default '{}'::jsonb
);
create index if not exists order_events_order_idx on order_events (order_id, at);

create table if not exists posts (
  id           text primary key default ('p-' || substr(md5(random()::text), 1, 10)),
  title        text not null default '',
  category     text not null check (category in ('News', 'New drop', 'Tips')),
  status       text not null check (status in ('published', 'draft')),
  body         text not null default '',
  published_at timestamptz,
  created_at   timestamptz not null default now()
);

-- Staff: Google accounts that can use the shop admin. Admins (the owners) are not stored here;
-- they come from the ADMIN_EMAILS environment variable and are managed in Vercel.
create table if not exists staff (
  email      text primary key check (email = lower(email)),
  added_by   text not null default '',
  created_at timestamptz not null default now()
);

alter table products enable row level security;
alter table orders   enable row level security;
alter table posts    enable row level security;
alter table staff    enable row level security;
alter table collections enable row level security;
alter table order_events enable row level security;
alter table cord_colors  enable row level security;

-- Seed: the six listings already in the shop, and the existing posts. Only inserted if missing.
insert into products (id, name, hex, tint, price, stock, shown, description, sort) values
  ('classic',  'Honey',    '#94693A', '#DFCFBF', 149, 42, true, 'Golden cord with the original shell-shaped NFC tag.', 1),
  ('flamingo', 'Petal',    '#D500B4', '#EBCFEA', 149, 18, true, 'Bright pink cord, our best seller.', 2),
  ('tide',     'Tide',     '#4F74C4', '#A6D2F1', 149, 35, true, 'Ocean-blue cord.', 3),
  ('honey',    'Sol',      '#F9C95E', '#EBE9C0', 149,  7, true, 'Sunny yellow cord.', 4),
  ('onyx',     'Onyx',     '#1C1C1E', '#D7D7DC', 149, 26, true, 'Charcoal cord that goes with everything.', 5),
  ('pearl',    'Pearl',    '#EFEBE3', '#E6E6EF', 149,  0, true, 'Soft white cord.', 6)
on conflict (id) do nothing;

-- (Listings may have no collection: collection_id null. The one-time move of pre-collection
-- listings into the Signature Collection ran on Dec 6, 2026 and is no longer repeated, so a
-- listing an admin takes out of a collection stays out.)

insert into posts (id, title, category, status, body, published_at, created_at) values
  ('p1', 'Set up your Shellie in minutes on your own', 'Tips', 'published',
   'Install any NFC changer app and hold your phone to the bracelet. Input what you want the world to see with limitless possibilities.',
   '2026-11-03 10:00+08', '2026-11-03 10:00+08'),
  ('p2', 'Meet the Signature Collection', 'New drop', 'published',
   'Six colors, one for every style. Honey, Petal, Tide, Sol, Onyx and Pearl are all ₱149 and come with the NFC tag ready to set up.',
   '2026-11-10 10:00+08', '2026-11-10 10:00+08'),
  ('p3', 'Holiday orders: last day to order', 'News', 'draft',
   'Want a Shellie under the tree? Order by [DATE] so it arrives before Christmas.',
   null, '2026-11-15 10:00+08')
on conflict (id) do nothing;

-- Listing photos: public bucket, written only by the server with the service key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Places an order atomically: checks each item is listed and in stock, takes it out of stock,
-- snapshots name/color/price, and inserts the order. Raises OUT_OF_STOCK:<productId> otherwise.
-- p_items: [{ "productId": "tide", "qty": 2 }, ...]
create or replace function place_order(
  p_email text, p_name text, p_phone text, p_city text, p_address text,
  p_payment text, p_note text, p_items jsonb
) returns text
language plpgsql
as $$
declare
  it      jsonb;
  qty     integer;
  p       products%rowtype;
  snap    jsonb := '[]'::jsonb;
  amount  integer := 0;
  new_id  text;
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::integer;
    if qty is null or qty < 1 or qty > 50 then
      raise exception 'BAD_QTY:%', it->>'productId';
    end if;

    update products set stock = stock - qty
     where id = it->>'productId' and shown and stock >= qty
       -- and not in a collection that's hidden from the shop
       and (collection_id is null or exists (select 1 from collections c where c.id = products.collection_id and c.shown))
    returning * into p;
    if not found then
      raise exception 'OUT_OF_STOCK:%', it->>'productId';
    end if;

    snap := snap || jsonb_build_object('productId', p.id, 'name', p.name, 'hex', p.hex, 'price', p.price, 'qty', qty);
    amount := amount + p.price * qty;
  end loop;

  insert into orders (user_email, name, phone, city, address, payment, note, items, total)
  values (lower(p_email), p_name, p_phone, p_city, p_address, p_payment, coalesce(p_note, ''), snap, amount)
  returning id into new_id;

  return new_id;
end;
$$;

-- Only the server (service role) may call it, never the public anon key.
revoke all on function place_order(text, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function place_order(text, text, text, text, text, text, text, jsonb) to service_role;

-- Changes an order's status and records it in order_events (p_by: who did it). Cancelling puts the
-- order's items back in stock (for listings that still exist) in the same transaction, so stock
-- can't drift. Cancelled orders are closed.
create or replace function change_order_status(p_id text, p_status text, p_by text) returns setof orders
language plpgsql
as $$
declare
  o  orders%rowtype;
  it jsonb;
begin
  select * into o from orders where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if o.status <> p_status then
    if o.status = 'cancelled' then
      raise exception 'ORDER_CLOSED';
    end if;
    if p_status = 'cancelled' then
      for it in select * from jsonb_array_elements(o.items) loop
        update products set stock = stock + (it->>'qty')::integer where id = it->>'productId';
      end loop;
    end if;
    update orders set status = p_status where id = p_id;
    insert into order_events (order_id, by_email, kind, from_status, to_status)
    values (p_id, lower(coalesce(p_by, '')), 'status', o.status, p_status);
  end if;

  return query select * from orders where id = p_id;
end;
$$;

revoke all on function change_order_status(text, text, text) from public, anon, authenticated;
grant execute on function change_order_status(text, text, text) to service_role;

-- The older two-argument version, kept so a deployment that's still running the previous code keeps
-- working (and its changes are still recorded, just without who made them).
create or replace function set_order_status(p_id text, p_status text) returns setof orders
language sql
as $$
  select * from change_order_status(p_id, p_status, '');
$$;

revoke all on function set_order_status(text, text) from public, anon, authenticated;
grant execute on function set_order_status(text, text) to service_role;

-- Deletes a collection in one transaction. Its listings aren't deleted: they move to "no collection"
-- (collection_id null). If the collection was hidden from the shop, they're also switched off, so
-- deleting it doesn't suddenly put them in the shop. Returns how many listings were moved.
create or replace function delete_collection(p_id text) returns integer
language plpgsql
as $$
declare
  c collections%rowtype;
  n integer;
begin
  select * into c from collections where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update products set collection_id = null, shown = shown and c.shown where collection_id = p_id;
  get diagnostics n = row_count;
  delete from collections where id = p_id;
  return n;
end;
$$;

revoke all on function delete_collection(text) from public, anon, authenticated;
grant execute on function delete_collection(text) to service_role;

-- Let Supabase's REST API see the new tables and function right away.
notify pgrst, 'reload schema';

-- Until the first real order exists, keep order numbers starting at PC-1001
-- (test orders during setup used up a few numbers).
select setval('order_number', 1001, false) where not exists (select 1 from orders);
