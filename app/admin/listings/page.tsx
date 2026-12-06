"use client";

import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { revealIfOffscreen } from "@/components/admin/ui";
import { ProductPhoto } from "@/components/ProductPhoto";
import { Switch } from "@/components/Switch";
import { useAdmin } from "@/lib/admin-store";
import { type Collection, type CordColor, type Product, formatPeso } from "@/lib/data";
import {
  addCordColorAction,
  createCollectionAction,
  createProductAction,
  deleteCollectionAction,
  deleteCordColorAction,
  deleteProductAction,
  removeProductPhotoAction,
  setProductPhotoAction,
  updateCollectionAction,
  updateProductAction,
} from "../actions";

// Same plain, square-cornered look as the Orders page: this is a work screen, not the shop.

type Editable = Partial<Pick<Product, "collectionId" | "name" | "hex" | "tint" | "price" | "stock" | "shown" | "description">>;

const HEX = /^#[0-9a-f]{6}$/i;

const ui = {
  input: "h-10 w-full min-w-0 rounded-md border border-[#DCE2EC] bg-white px-3 text-base text-ink sm:text-sm focus:border-navy",
  label: "text-[13px] font-medium text-[#3A4456]",
  primary: "h-10 whitespace-nowrap rounded-lg bg-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ink disabled:opacity-60",
  secondary: "h-10 whitespace-nowrap rounded-lg border border-[#DCE2EC] bg-white px-3 text-sm font-medium text-ink transition-colors hover:bg-[#F1F4F9] disabled:opacity-60",
  small: "h-8 whitespace-nowrap rounded-md border border-[#DCE2EC] bg-white px-2.5 text-[13px] font-medium text-ink transition-colors hover:bg-[#F1F4F9] disabled:opacity-60",
  danger: "h-10 whitespace-nowrap rounded-lg border border-[#E3B4B2] bg-white px-4 text-sm font-semibold text-[#A11410] transition-colors hover:bg-[#FDF3F3] disabled:opacity-60",
  dangerSmall: "h-8 whitespace-nowrap rounded-md border border-[#E3B4B2] bg-white px-2.5 text-[13px] font-medium text-[#A11410] transition-colors hover:bg-[#FDF3F3] disabled:opacity-60",
  panel: "rounded-md border border-[#E3E8F0] bg-[#F8FAFC] p-3",
};

function stateOf(p: Product) {
  if (!p.shown) return { label: "Hidden", className: "bg-[#F0F1F3] text-[#5B6170]", dot: "bg-[#9AA0AC]" };
  if (p.stock === 0) return { label: "Sold out", className: "bg-[#FDECEC] text-[#A11410]", dot: "bg-[#E5100C]" };
  if (p.stock < 10) return { label: "Low stock", className: "bg-[#FFF6DB] text-[#7A5200]", dot: "bg-[#E0A100]" };
  return { label: "In the shop", className: "bg-[#E7F5EC] text-[#14663D]", dot: "bg-[#22A35A]" };
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden className={`flex-none transition-transform duration-200 ${open ? "rotate-90" : ""}`}>
      <path d="M7 4.5 12.5 10 7 15.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A small on/off switch that fits in a header bar. */
function MiniSwitch({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-5 w-9 flex-none rounded-full transition-colors disabled:opacity-60 ${checked ? "bg-navy" : "bg-[#C5CFDE]"}`}
    >
      <span aria-hidden className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-[left] duration-200 ${checked ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

export default function ListingsPage() {
  const { products, setProducts, collections, setCollections } = useAdmin();
  const [selId, setSelId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "error">("");
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const sel = products.find((p) => p.id === selId);

  // Field edits show immediately and are saved together shortly after typing stops.
  const queued = useRef(new Map<string, Editable>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function flush() {
    timer.current = null;
    const batch = [...queued.current];
    queued.current.clear();
    if (!batch.length) return;
    setSaveState("saving");
    Promise.all(batch.map(([id, changes]) => updateProductAction(id, changes)))
      .then(() => setSaveState(queued.current.size ? "saving" : "saved"))
      .catch(() => setSaveState("error"));
  }

  function patch(changes: Editable) {
    if (!selId) return;
    setProducts((ps) => ps.map((p) => (p.id === selId ? { ...p, ...changes } : p)));
    queued.current.set(selId, { ...queued.current.get(selId), ...changes });
    setSaveState("saving");
    setNotice("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  async function run<T>(work: () => Promise<T>, failMsg: string) {
    setBusy(true);
    try {
      return await work();
    } catch (e) {
      setNotice(e instanceof Error && e.message && !e.message.includes("digest") ? e.message : failMsg);
    } finally {
      setBusy(false);
    }
  }
  const num = (v: string) => Math.max(0, parseInt(v, 10) || 0);

  function select(id: string) {
    // Tapping the open listing again closes the editor.
    if (id === selId) return setSelId(null);
    setSelId(id);
    setSaveState("");
    revealIfOffscreen("listing-editor");
  }

  function toggle(key: string) {
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function addListing(collectionId: string | null) {
    const p = await run(() => createProductAction(collectionId), "Couldn't add a listing. Try again.");
    if (!p) return;
    setProducts((ps) => [...ps, p]);
    if (collectionId) setCollapsed((s) => (s.has(collectionId) ? new Set([...s].filter((k) => k !== collectionId)) : s));
    else setCollapsed((s) => (s.has("none") ? new Set([...s].filter((k) => k !== "none")) : s));
    setSelId(p.id);
    setSaveState("");
    revealIfOffscreen("listing-editor");
    const where = collections.find((c) => c.id === collectionId)?.name;
    setNotice(`New listing added${where ? ` to ${where}` : " with no collection"}. It stays hidden until you switch on Show in the shop.`);
  }

  async function addCollection() {
    const c = await run(() => createCollectionAction({ name: "New collection", subtitle: "" }), "Couldn't add a collection. Try again.");
    if (!c) return;
    setCollections((cs) => [...cs, c]);
    setNotice("New collection added. Give it a name, then add Shellies to it. It shows in the shop once it has a listing that's switched on.");
    requestAnimationFrame(() => document.getElementById(`collection-${c.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function saveCollection(id: string, change: { name?: string; subtitle?: string; shown?: boolean }) {
    setCollections((cs) => cs.map((c) => (c.id === id ? { ...c, ...change } : c)));
    updateCollectionAction(id, change)
      .then(() => {
        if (change.shown === undefined) return;
        const c = collections.find((x) => x.id === id);
        setNotice(change.shown ? `${c?.name ?? "The collection"} is back in the shop.` : `${c?.name ?? "The collection"} is hidden from the shop. Its listings can't be bought until you show it again.`);
      })
      .catch((e: Error) => setNotice(e.message && !e.message.includes("digest") ? e.message : "Couldn't save the collection. Try again."));
  }

  async function removeCollection(c: Collection) {
    const moved = await run(() => deleteCollectionAction(c.id), "Couldn't delete that collection. Try again.");
    if (moved === undefined) return;
    setCollections((cs) => cs.filter((x) => x.id !== c.id));
    // Mirror what the database did: its listings now have no collection, and are switched off if it was hidden.
    setProducts((ps) => ps.map((p) => (p.collectionId === c.id ? { ...p, collectionId: null, shown: p.shown && c.shown } : p)));
    setNotice(
      moved > 0
        ? `${c.name} was deleted. Its ${moved === 1 ? "Shellie" : `${moved} Shellies`} moved to No collection${c.shown ? "" : " and stay hidden from the shop"}.`
        : `${c.name} was deleted.`,
    );
  }

  const known = new Set(collections.map((c) => c.id));
  const unfiled = products.filter((p) => !p.collectionId || !known.has(p.collectionId));

  function grid(items: Product[]) {
    return (
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
        {items.map((p) => {
          const st = stateOf(p);
          const on = p.id === selId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => select(p.id)}
              aria-pressed={on}
              className={`flex min-w-0 flex-col items-center gap-1 rounded-md border bg-white p-2.5 text-center transition-colors ${on ? "border-navy shadow-[inset_0_0_0_1px_#0040A0] bg-[#F5F8FE]" : "border-[#E3E8F0] hover:border-[#C5CFDE] hover:bg-[#FAFBFD]"}`}
            >
              <span className={`block w-full max-w-[96px] ${p.shown ? "" : "opacity-60"}`}>
                <ProductPhoto product={p} decorative rounded="rounded-md" sizes="96px" />
              </span>
              <span className="mt-0.5 w-full truncate text-sm font-semibold text-ink">{p.name}</span>
              <span className="text-xs tabular-nums text-[#5B6578]">
                {formatPeso(p.price)} · {p.stock} in stock
              </span>
              <span className={`mt-0.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${st.className}`}>
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                {st.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 text-[#1B2333]">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#DCE2EC] pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-[28px]">Shellie listings</h1>
          <p className="mt-1 text-[15px] text-[#5B6578]">Set prices and stock, group Shellies into collections, and choose what shows in the shop.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ui.secondary} disabled={busy} onClick={addCollection}>
            + New collection
          </button>
          <button type="button" className={ui.primary} disabled={busy} onClick={() => addListing(null)}>
            + Add a Shellie
          </button>
        </div>
      </header>

      {notice && (
        <p role="status" className="flex items-center justify-between gap-3 rounded-lg border border-[#B9D3F5] bg-[#EEF5FF] px-4 py-2.5 text-sm text-[#1F3F86]">
          {notice}
          <button type="button" onClick={() => setNotice("")} className="text-sm font-medium underline">
            Dismiss
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_min(480px,100%)] flex-col gap-3">
          {collections.map((c) => {
            const items = products.filter((p) => p.collectionId === c.id);
            const open = !collapsed.has(c.id);
            return (
              <section key={c.id} id={`collection-${c.id}`} aria-label={c.name} className={`overflow-hidden rounded-lg border bg-white ${c.shown ? "border-[#DCE2EC]" : "border-dashed border-[#C5CFDE]"}`}>
                <CollectionHeader
                  collection={c}
                  count={items.length}
                  open={open}
                  busy={busy}
                  onToggle={() => toggle(c.id)}
                  onSave={(change) => saveCollection(c.id, change)}
                  onAdd={() => addListing(c.id)}
                  onDelete={() => removeCollection(c)}
                />
                {open &&
                  (items.length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-[#5B6578]">No Shellies in this collection yet.</p>
                  ) : (
                    <div className={c.shown ? "" : "opacity-55"}>{grid(items)}</div>
                  ))}
              </section>
            );
          })}

          {unfiled.length > 0 && (
            <section aria-label="No collection" className="overflow-hidden rounded-lg border border-dashed border-[#C5CFDE] bg-white">
              <div className={`flex items-center gap-2 bg-[#F6F8FB] px-3 py-2 ${collapsed.has("none") ? "" : "border-b border-[#E8ECF2]"}`}>
                <button
                  type="button"
                  onClick={() => toggle("none")}
                  aria-expanded={!collapsed.has("none")}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left text-[#3A4456]"
                >
                  <Chevron open={!collapsed.has("none")} />
                  <span className="font-semibold text-ink">No collection</span>
                  <span className="text-[13px] tabular-nums text-[#8A93A5]">{unfiled.length}</span>
                </button>
                <span className="hidden text-[13px] text-[#8A93A5] sm:inline">Pick a collection in the editor to move one.</span>
              </div>
              {!collapsed.has("none") && grid(unfiled)}
            </section>
          )}

          {collections.length === 0 && unfiled.length === 0 && (
            <p className="rounded-lg border border-[#DCE2EC] bg-white px-4 py-10 text-center text-[#5B6578]">No listings yet. Add a Shellie or a collection to start.</p>
          )}
        </div>

        {sel && (
          <form
            key={sel.id}
            id="listing-editor"
            aria-label={`Edit ${sel.name}`}
            onSubmit={(e) => e.preventDefault()}
            className="flex min-w-0 flex-[1_1_min(340px,100%)] scroll-mt-4 flex-col rounded-lg border border-[#DCE2EC] bg-white md:sticky md:top-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E8ECF2] px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-[0.06em] text-[#5B6578]">Edit listing</p>
                <h2 className="truncate text-lg font-semibold text-ink">{sel.name || "Untitled"}</h2>
                <p aria-live="polite" className={`text-[13px] ${saveState === "error" ? "text-[#A11410]" : "text-[#5B6578]"}`}>
                  {saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Couldn't save. Try again." : "Changes save automatically."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelId(null)}
                aria-label="Close editor"
                title="Close"
                className="-mr-1 flex h-8 w-8 flex-none items-center justify-center rounded-md text-[#5B6578] transition-colors hover:bg-[#F1F4F9] hover:text-ink"
              >
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
                  <path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-3.5 px-4 py-4">
              <div className={`flex items-center gap-3 ${ui.panel}`}>
                <span key={sel.image ?? "none"} className="block w-16 flex-none">
                  <ProductPhoto product={sel} decorative rounded="rounded-md" sizes="64px" />
                </span>
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <label htmlFor="l-photo" className={`${ui.small} inline-flex cursor-pointer items-center`}>
                    {busy ? "Working…" : sel.image ? "Replace photo" : "Upload photo"}
                  </label>
                  <input
                    id="l-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={busy}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      if (file.size > 4 * 1024 * 1024) {
                        setNotice("That photo is over 4 MB. Choose a smaller one.");
                        return;
                      }
                      const form = new FormData();
                      form.set("photo", file);
                      const id = sel.id;
                      const p = await run(() => setProductPhotoAction(id, form), "Couldn't upload that photo. Try again.");
                      if (p) setProducts((ps) => ps.map((x) => (x.id === id ? { ...x, image: p.image } : x)));
                    }}
                  />
                  {sel.image ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const id = sel.id;
                        const p = await run(() => removeProductPhotoAction(id), "Couldn't remove the photo. Try again.");
                        if (p) setProducts((ps) => ps.map((x) => (x.id === id ? { ...x, image: null } : x)));
                      }}
                      className="text-[13px] font-medium text-[#A11410] hover:underline"
                    >
                      Remove photo
                    </button>
                  ) : (
                    <span className="text-xs text-[#5B6578]">JPG, PNG or WebP, up to 4 MB. Square looks best.</span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="l-name" className={ui.label}>Name</label>
                <input id="l-name" value={sel.name} onChange={(e) => patch({ name: e.target.value })} className={ui.input} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="l-collection" className={ui.label}>Collection</label>
                <select
                  id="l-collection"
                  value={sel.collectionId && known.has(sel.collectionId) ? sel.collectionId : ""}
                  onChange={(e) => patch({ collectionId: e.target.value || null })}
                  className={ui.input}
                >
                  <option value="">No collection</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="l-price" className={ui.label}>Price (₱)</label>
                  <input id="l-price" type="number" min={0} value={sel.price} onChange={(e) => patch({ price: num(e.target.value) })} className={`${ui.input} tabular-nums`} />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="l-stock" className={ui.label}>In stock</label>
                  <input id="l-stock" type="number" min={0} value={sel.stock} onChange={(e) => patch({ stock: num(e.target.value) })} className={`${ui.input} tabular-nums`} />
                </div>
              </div>
              <CordColorField key={sel.id} value={sel.hex} onChange={(hex) => patch({ hex })} onMessage={setNotice} />
              <div className="flex flex-col gap-1">
                <label htmlFor="l-desc" className={ui.label}>Description</label>
                <textarea
                  id="l-desc"
                  rows={3}
                  value={sel.description}
                  onChange={(e) => patch({ description: e.target.value })}
                  className="resize-y rounded-md border border-[#DCE2EC] bg-white px-3 py-2 text-base text-ink sm:text-sm focus:border-navy"
                />
              </div>
              <div className={`flex items-center justify-between gap-3 ${ui.panel} py-2`}>
                <span className="text-sm font-medium">Show in the shop</span>
                <Switch checked={sel.shown} label="Show in the shop" onChange={() => patch({ shown: !sel.shown })} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[#E8ECF2] px-4 py-3">
              <ConfirmButton
                label="Remove this listing"
                question={`Remove ${sel.name} from your listings? Past orders keep their details.`}
                confirmLabel="Remove"
                className={ui.danger}
                disabled={busy}
                onConfirm={async () => {
                  const { id, name } = sel;
                  queued.current.delete(id);
                  const ok = await run(async () => (await deleteProductAction(id), true), "Couldn't remove that listing. Try again.");
                  if (!ok) return;
                  setProducts((ps) => ps.filter((p) => p.id !== id));
                  setSelId(null);
                  setNotice(`${name} was removed from your listings.`);
                }}
              />
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/** A collection's bar: collapse toggle, name and subtitle (edited in place), add and remove. */
function CollectionHeader({
  collection,
  count,
  open,
  busy,
  onToggle,
  onSave,
  onAdd,
  onDelete,
}: {
  collection: Collection;
  count: number;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onSave: (change: { name?: string; subtitle?: string; shown?: boolean }) => void;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(collection.name);
  const [subtitle, setSubtitle] = useState(collection.subtitle);
  const field = "h-8 min-w-0 rounded-md border border-transparent bg-transparent px-2 text-ink hover:border-[#DCE2EC] focus:border-navy focus:bg-white";

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 bg-[#F6F8FB] px-3 py-2 ${open ? "border-b border-[#E8ECF2]" : ""}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${open ? "Collapse" : "Expand"} ${collection.name}`}
        className="flex h-8 w-8 flex-none items-center justify-center rounded-md text-[#3A4456] transition-colors hover:bg-[#E9EEF5]"
      >
        <Chevron open={open} />
      </button>
      <div className="flex min-w-0 flex-[1_1_260px] flex-wrap items-center gap-x-1 gap-y-1">
        <input
          aria-label="Collection name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const v = name.trim();
            if (!v) return setName(collection.name);
            if (v !== collection.name) onSave({ name: v });
          }}
          className={`${field} flex-[1_1_140px] text-[15px] font-semibold`}
        />
        <input
          aria-label="Collection subtitle (optional)"
          value={subtitle}
          maxLength={80}
          placeholder="Add a subtitle"
          onChange={(e) => setSubtitle(e.target.value)}
          onBlur={() => subtitle.trim() !== collection.subtitle && onSave({ subtitle: subtitle.trim() })}
          className={`${field} flex-[1_1_140px] text-[13px] text-[#5B6578] placeholder:text-[#A3ABBA]`}
        />
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <span className="px-1 text-[13px] tabular-nums text-[#8A93A5]">{count === 1 ? "1 Shellie" : `${count} Shellies`}</span>
        <label className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-medium text-[#3A4456]">
          <MiniSwitch checked={collection.shown} disabled={busy} label={`Show ${collection.name} in the shop`} onChange={() => onSave({ shown: !collection.shown })} />
          <span aria-hidden className={collection.shown ? "" : "text-[#A11410]"}>{collection.shown ? "In shop" : "Hidden"}</span>
        </label>
        <button type="button" disabled={busy} onClick={onAdd} className={ui.small}>
          + Add here
        </button>
        <ConfirmButton
          label="Delete"
          question={
            count > 0
              ? `Delete ${collection.name}? Its ${count === 1 ? "Shellie moves" : `${count} Shellies move`} to No collection. No listings are deleted.`
              : `Delete the ${collection.name} collection?`
          }
          confirmLabel="Delete collection"
          className={ui.dangerSmall}
          disabled={busy}
          onConfirm={onDelete}
        />
      </div>
    </div>
  );
}

/** A color: the system color picker, plus a hex field for an exact value. `children` sits beside them. */
function ColorPicker({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  children?: React.ReactNode;
}) {
  const [text, setText] = useState(value.toUpperCase());
  const [lastValue, setLastValue] = useState(value);
  // Follow changes made elsewhere (e.g. tapping a swatch).
  if (value !== lastValue) {
    setLastValue(value);
    setText(value.toUpperCase());
  }
  const valid = HEX.test(text);

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <label className="relative h-9 w-9 flex-none cursor-pointer overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#DCE2EC]" style={{ background: value }}>
        <span className="sr-only">Pick a color</span>
        <input
          type="color"
          value={HEX.test(value) ? value.toLowerCase() : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <div className="flex min-w-0 flex-[1_1_120px] flex-col gap-0.5">
        <label htmlFor={id} className="truncate text-[13px] font-medium text-[#3A4456]">{label}</label>
        <input
          id={id}
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!valid}
          onChange={(e) => {
            let v = e.target.value.trim().toUpperCase();
            if (v && !v.startsWith("#")) v = "#" + v;
            setText(v);
            if (HEX.test(v)) onChange(v);
          }}
          onBlur={() => !valid && setText(value.toUpperCase())}
          className={`h-8 w-full max-w-[120px] rounded-md border bg-white px-2 font-mono text-sm uppercase text-ink ${valid ? "border-[#DCE2EC] focus:border-navy" : "border-[#E5100C]"}`}
        />
      </div>
      {children}
    </div>
  );
}

/** The cord color of a listing. Swatches come from the palette; the + circle adds a new one;
 *  picking a palette swatch shows a Delete button next to the color editor. */
function CordColorField({ value, onChange, onMessage }: { value: string; onChange: (hex: string) => void; onMessage: (msg: string) => void }) {
  const { cordColors, setCordColors } = useAdmin();
  const [adding, setAdding] = useState(false);
  const [newHex, setNewHex] = useState("#4F74C4");
  const [newName, setNewName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const current = cordColors.find((c) => same(c.hex, value));
  const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message && !e.message.includes("digest") ? e.message : fallback);

  async function add() {
    const name = newName.trim();
    if (!name) return onMessage("Give the new color a name, like “Ocean blue”.");
    setBusy(true);
    try {
      const c = await addCordColorAction({ name, hex: newHex });
      setCordColors((cs) => [...cs, c]);
      onChange(c.hex);
      setAdding(false);
      setNewName("");
      onMessage(`${c.name} was added to your cord colors.`);
    } catch (e) {
      onMessage(errorText(e, "Couldn't add that color. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: CordColor) {
    setBusy(true);
    try {
      await deleteCordColorAction(c.id);
      setCordColors((cs) => cs.filter((x) => x.id !== c.id));
      setConfirmDelete(false);
      onMessage(`${c.name} was deleted from your cord colors. This listing keeps the color.`);
    } catch (e) {
      onMessage(errorText(e, "Couldn't delete that color. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const swatch = "h-8 w-8 rounded-full transition-transform hover:scale-110";
  const ring = "0 0 0 2px #FFFFFF, 0 0 0 4px #0B2A5B";

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className={`${ui.label} mb-1`}>Cord color</legend>
      <div className="flex flex-wrap gap-2 p-0.5">
        {!current && HEX.test(value) && (
          <span title="Current color (not in your palette)" className={`${swatch} block`} style={{ background: value, boxShadow: ring }}>
            <span className="sr-only">Current color, not in your palette</span>
          </span>
        )}
        {cordColors.map((c) => {
          const on = same(c.hex, value);
          return (
            <button
              key={c.id}
              type="button"
              title={c.name}
              aria-label={c.name}
              aria-pressed={on}
              onClick={() => {
                onChange(c.hex);
                setConfirmDelete(false);
                setAdding(false);
              }}
              className={swatch}
              style={{ background: c.hex, boxShadow: on ? ring : "inset 0 0 0 1px rgba(0,0,0,0.08)" }}
            />
          );
        })}
        <button
          type="button"
          title="Add a color"
          aria-label="Add a color"
          aria-expanded={adding}
          onClick={() => {
            setAdding((a) => !a);
            setConfirmDelete(false);
          }}
          className={`${swatch} flex items-center justify-center border border-dashed border-[#9AA6B8] bg-white text-[#3A4456] ${adding ? "border-navy text-navy" : ""}`}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      {adding ? (
        <div className={`flex flex-col gap-2.5 ${ui.panel}`}>
          <ColorPicker id="new-hex" label="New color" value={newHex} onChange={setNewHex} />
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-[1_1_150px] flex-col gap-0.5">
              <span className="text-[13px] font-medium text-[#3A4456]">Name</span>
              <input
                autoFocus
                value={newName}
                maxLength={40}
                placeholder="e.g. Ocean blue"
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
                className="h-8 w-full rounded-md border border-[#DCE2EC] bg-white px-2 text-base text-ink sm:text-sm focus:border-navy"
              />
            </label>
            <button type="button" disabled={busy} onClick={add} className="h-8 rounded-md bg-navy px-3 text-[13px] font-semibold text-white transition-colors hover:bg-ink disabled:opacity-60">
              Add color
            </button>
            <button type="button" onClick={() => setAdding(false)} className={ui.small}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className={`flex flex-col gap-2.5 ${ui.panel}`}>
          <ColorPicker id="l-hex" label={current ? current.name : "Custom color"} value={value} onChange={onChange}>
            {current && !confirmDelete && (
              <button type="button" onClick={() => setConfirmDelete(true)} className={`${ui.dangerSmall} ml-auto`}>
                Delete
              </button>
            )}
          </ColorPicker>
          {current && confirmDelete && (
            <div role="group" aria-label={`Delete ${current.name}?`} className="flex flex-wrap items-center gap-2 rounded-md border border-[#E3B4B2] bg-[#FDF3F3] p-2.5">
              <p className="min-w-0 flex-[1_1_180px] text-[13px] font-medium text-[#A11410]">
                Delete {current.name} from your cord colors? Listings using it keep their color.
              </p>
              <div className="flex gap-1.5">
                <button type="button" autoFocus disabled={busy} onClick={() => remove(current)} className="h-8 rounded-md bg-[#A11410] px-3 text-[13px] font-semibold text-white disabled:opacity-60">
                  Delete color
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className={ui.small}>
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
