"use client";

import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { PageTitle, Pill, Toast, coralBtn, dangerBtn, inputClass, labelClass, primaryBtn, revealIfOffscreen } from "@/components/admin/ui";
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

type Editable = Partial<Pick<Product, "collectionId" | "name" | "hex" | "tint" | "price" | "stock" | "shown" | "description">>;

function stateOf(p: Product) {
  if (!p.shown) return { label: "Hidden", className: "bg-[#E6E6E6] text-[#555]" };
  if (p.stock === 0) return { label: "Sold out", className: "bg-[#FDDADA] text-crimson" };
  if (p.stock < 10) return { label: "Low stock", className: "bg-[#FFF1C7] text-[#7A5200]" };
  return { label: "In the shop", className: "bg-[#D7F2E2] text-[#14663D]" };
}

const HEX = /^#[0-9a-f]{6}$/i;

export default function ListingsPage() {
  const { products, setProducts, collections, setCollections } = useAdmin();
  const [selId, setSelId] = useState<string | null>(products[0]?.id ?? null);
  const [toast, setToast] = useState("");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "error">("");
  const [busy, setBusy] = useState(false);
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
    setToast("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  async function run<T>(work: () => Promise<T>, failMsg: string) {
    setBusy(true);
    try {
      return await work();
    } catch (e) {
      setToast(e instanceof Error && e.message && !e.message.includes("digest") ? e.message : failMsg);
    } finally {
      setBusy(false);
    }
  }
  const num = (v: string) => Math.max(0, parseInt(v, 10) || 0);

  async function addListing(collectionId: string | undefined) {
    if (!collectionId) return;
    const p = await run(() => createProductAction(collectionId), "Couldn't add a listing. Try again.");
    if (!p) return;
    setProducts((ps) => [...ps, p]);
    setSelId(p.id);
    revealIfOffscreen("listing-editor");
    const where = collections.find((c) => c.id === collectionId)?.name;
    setToast(`New listing added${where ? ` to ${where}` : ""}. It stays hidden until you switch on Show in the shop.`);
  }

  async function addCollection() {
    const c = await run(() => createCollectionAction({ name: "New collection", subtitle: "" }), "Couldn't add a collection. Try again.");
    if (!c) return;
    setCollections((cs) => [...cs, c]);
    setToast("New collection added. Give it a name, then add Shellies to it. It shows in the shop once it has a listing that's switched on.");
    requestAnimationFrame(() => document.getElementById(`collection-${c.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function saveCollection(id: string, patch: { name?: string; subtitle?: string }) {
    setCollections((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    updateCollectionAction(id, patch).catch((e: Error) => setToast(e.message && !e.message.includes("digest") ? e.message : "Couldn't save the collection. Try again."));
  }

  async function removeCollection(c: Collection) {
    const ok = await run(async () => (await deleteCollectionAction(c.id), true), "Couldn't remove that collection. Try again.");
    if (!ok) return;
    setCollections((cs) => cs.filter((x) => x.id !== c.id));
    setToast(`${c.name} was removed.`);
  }

  return (
    <>
      <Toast message={toast} />
      <PageTitle
        title="Shellie listings"
        intro="Set prices and stock, and choose which colors show in the shop."
        action={
          <div className="flex flex-wrap gap-3">
            <button type="button" className={primaryBtn} disabled={busy} onClick={addCollection}>
              + New collection
            </button>
            <button type="button" className={coralBtn} disabled={busy || !collections.length} onClick={() => addListing(sel?.collectionId || collections[0]?.id)}>
              + Add a Shellie
            </button>
          </div>
        }
      />

      <div className="rise rise-2 flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_min(480px,100%)] flex-col gap-7">
          {collections.map((c, ci) => {
            const items = products.filter((p) => p.collectionId === c.id || (ci === 0 && !collections.some((x) => x.id === p.collectionId)));
            return (
              <section key={c.id} aria-label={c.name} className="flex flex-col gap-3">
                <CollectionHeader
                  collection={c}
                  count={items.length}
                  busy={busy}
                  canDelete={collections.length > 1 && items.length === 0}
                  onSave={(patch) => saveCollection(c.id, patch)}
                  onAdd={() => addListing(c.id)}
                  onDelete={() => removeCollection(c)}
                />
                {items.length === 0 ? (
                  <p className="rounded-[24px] border-2 border-dashed border-[#C9D6EA] px-4 py-6 text-center text-[15px] text-muted">
                    No Shellies in this collection yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-4">
                    {items.map((p) => {
                      const st = stateOf(p);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelId(p.id);
                            revealIfOffscreen("listing-editor");
                          }}
                          className={`lift wiggle-host flex min-w-0 flex-col items-center gap-1.5 rounded-[24px] border-[3px] bg-white p-3 sm:gap-2 sm:rounded-[28px] sm:p-[18px] ${p.id === selId ? "border-navy" : "border-transparent"} ${p.shown ? "" : "opacity-60"}`}
                        >
                          <ProductPhoto product={p} decorative className="max-w-[150px]" />
                          <span className="text-[17px] font-bold sm:text-[19px]">{p.name}</span>
                          <span className="text-center text-sm sm:text-[15px]">
                            {formatPeso(p.price)} · {p.stock} in stock
                          </span>
                          <Pill key={st.label} className={`pop py-1! text-xs! ${st.className}`}>{st.label}</Pill>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {sel && (
          <form key={sel.id} id="listing-editor" aria-label="Edit listing" onSubmit={(e) => e.preventDefault()} className="pop flex min-w-0 flex-[1_1_min(340px,100%)] scroll-mt-4 flex-col gap-3.5 rounded-[28px] bg-periwinkle p-5 sm:rounded-[32px] sm:p-[26px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-[28px] font-extrabold tracking-[-0.02em]">Edit {sel.name}</h2>
              <span aria-live="polite" className={`text-sm font-semibold ${saveState === "error" ? "text-crimson" : "text-muted"}`}>
                {saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Couldn't save. Try again." : ""}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <span className={labelClass}>Photo</span>
              <div className="flex items-center gap-4 rounded-2xl bg-sky p-3">
                <span key={sel.image ?? "none"} className="pop block w-24 flex-none">
                  <ProductPhoto product={sel} decorative sizes="96px" />
                </span>
                <div className="flex min-w-0 flex-col gap-2">
                  <label htmlFor="l-photo" className="bubbly inline-flex h-11 cursor-pointer items-center justify-center rounded-[14px] bg-navy px-4 text-[15px] font-bold text-white">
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
                        setToast("That photo is over 4 MB. Choose a smaller one.");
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
                      className="text-left text-sm font-semibold text-crimson"
                    >
                      Remove photo
                    </button>
                  ) : (
                    <span className="text-[13px] text-muted">JPG, PNG or WebP, up to 4 MB. Square photos look best.</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="l-name" className={labelClass}>Name</label>
              <input id="l-name" value={sel.name} onChange={(e) => patch({ name: e.target.value })} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="l-collection" className={labelClass}>Collection</label>
              <select
                id="l-collection"
                value={collections.some((c) => c.id === sel.collectionId) ? sel.collectionId : collections[0]?.id}
                onChange={(e) => patch({ collectionId: e.target.value })}
                className={inputClass}
              >
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="l-price" className={labelClass}>Price (₱)</label>
                <input id="l-price" type="number" min={0} value={sel.price} onChange={(e) => patch({ price: num(e.target.value) })} className={inputClass} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="l-stock" className={labelClass}>In stock</label>
                <input id="l-stock" type="number" min={0} value={sel.stock} onChange={(e) => patch({ stock: num(e.target.value) })} className={inputClass} />
              </div>
            </div>
            <CordColorField key={sel.id} value={sel.hex} onChange={(hex) => patch({ hex })} onMessage={setToast} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="l-desc" className={labelClass}>Description</label>
              <textarea id="l-desc" rows={3} value={sel.description} onChange={(e) => patch({ description: e.target.value })} className="resize-y rounded-[14px] bg-field px-3.5 py-3 text-base text-ink" />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-sky px-3.5 py-3">
              <span className="font-semibold">Show in the shop</span>
              <Switch checked={sel.shown} label="Show in the shop" onChange={() => patch({ shown: !sel.shown })} />
            </div>
            <ConfirmButton
              label="Remove this listing"
              question={`Remove ${sel.name} from your listings? Past orders keep their details.`}
              confirmLabel="Remove"
              className={dangerBtn}
              disabled={busy}
              onConfirm={async () => {
                const { id, name } = sel;
                queued.current.delete(id);
                const ok = await run(async () => (await deleteProductAction(id), true), "Couldn't remove that listing. Try again.");
                if (!ok) return;
                const rest = products.filter((p) => p.id !== id);
                setProducts(rest);
                setSelId(rest[0]?.id ?? null);
                setToast(`${name} was removed from your listings.`);
              }}
            />
          </form>
        )}
      </div>
    </>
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
    <div className="flex flex-wrap items-center gap-3">
      <label className="bubbly relative h-11 w-11 flex-none cursor-pointer overflow-hidden rounded-full border-4 border-white" style={{ background: value }}>
        <span className="sr-only">Pick a color</span>
        <input
          type="color"
          value={HEX.test(value) ? value.toLowerCase() : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <div className="flex min-w-0 flex-[1_1_140px] flex-col gap-1">
        <label htmlFor={id} className="text-sm font-bold">{label}</label>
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
          className={`${inputClass} h-11! w-full max-w-[160px] font-mono uppercase ${valid ? "" : "ring-2 ring-crimson"}`}
        />
      </div>
      {children}
    </div>
  );
}

/** A collection's name and subtitle, edited in place, with its add and remove buttons. */
function CollectionHeader({
  collection,
  count,
  busy,
  canDelete,
  onSave,
  onAdd,
  onDelete,
}: {
  collection: Collection;
  count: number;
  busy: boolean;
  canDelete: boolean;
  onSave: (patch: { name?: string; subtitle?: string }) => void;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(collection.name);
  const [subtitle, setSubtitle] = useState(collection.subtitle);

  return (
    <div id={`collection-${collection.id}`} className="flex flex-wrap items-end gap-3 rounded-[24px] bg-white p-4 shadow-[0_10px_30px_rgba(0,64,160,0.06)]">
      <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
        <label htmlFor={`c-name-${collection.id}`} className="text-sm font-bold">Collection name</label>
        <input
          id={`c-name-${collection.id}`}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const v = name.trim();
            if (!v) return setName(collection.name);
            if (v !== collection.name) onSave({ name: v });
          }}
          className={`${inputClass} font-bold`}
        />
      </div>
      <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
        <label htmlFor={`c-sub-${collection.id}`} className="text-sm font-bold">Subtitle <span className="font-normal text-muted">(optional)</span></label>
        <input
          id={`c-sub-${collection.id}`}
          value={subtitle}
          maxLength={80}
          placeholder="e.g. The original edition"
          onChange={(e) => setSubtitle(e.target.value)}
          onBlur={() => subtitle.trim() !== collection.subtitle && onSave({ subtitle: subtitle.trim() })}
          className={inputClass}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-1 text-sm text-muted">{count === 1 ? "1 Shellie" : `${count} Shellies`}</span>
        <button type="button" disabled={busy} onClick={onAdd} className="bubbly h-11 rounded-[14px] bg-coral px-4 text-[15px] font-bold text-white">
          + Add here
        </button>
        {canDelete && (
          <ConfirmButton
            label="Remove"
            question={`Remove the ${collection.name} collection?`}
            confirmLabel="Remove collection"
            className="bubbly h-11 rounded-[14px] border-2 border-[#E86A6A] bg-[#F4D6DC] px-4 text-[15px] font-bold text-crimson"
            disabled={busy}
            onConfirm={onDelete}
          />
        )}
      </div>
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
    if (!name) return onMessage("Give the new color a name, like \u201cOcean blue\u201d.");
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

  const swatch = "bubbly h-11 w-11 rounded-full";
  const ring = "0 0 0 3px #0B2A5B";

  return (
    <fieldset>
      <legend className={`${labelClass} mb-2`}>Cord color</legend>
      <div className="flex flex-wrap gap-2">
        {!current && HEX.test(value) && (
          <span title="Current color (not in your palette)" className={`${swatch} border-4 border-white`} style={{ background: value, boxShadow: ring }}>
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
              className={`${swatch} border-4 border-white`}
              style={{ background: c.hex, boxShadow: on ? ring : undefined }}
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
          className={`${swatch} flex items-center justify-center border-2 border-dashed border-navy/50 bg-white text-navy`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      {adding ? (
        <div className="pop mt-3 flex flex-col gap-3 rounded-2xl bg-sky p-3">
          <ColorPicker id="new-hex" label="New color" value={newHex} onChange={setNewHex} />
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-[1_1_160px] flex-col gap-1">
              <span className="text-sm font-bold">Name</span>
              <input
                autoFocus
                value={newName}
                maxLength={40}
                placeholder="e.g. Ocean blue"
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
                className={`${inputClass} h-11!`}
              />
            </label>
            <button type="button" disabled={busy} onClick={add} className="bubbly h-11 rounded-[14px] bg-navy px-4 text-[15px] font-bold text-white disabled:opacity-60">
              Add color
            </button>
            <button type="button" onClick={() => setAdding(false)} className="bubbly h-11 rounded-[14px] bg-white px-4 text-[15px] font-bold text-ink">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-sky p-3">
          <ColorPicker id="l-hex" label={current ? current.name : "Custom color"} value={value} onChange={onChange}>
            {current && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="bubbly ml-auto h-11 rounded-[14px] border-2 border-[#E86A6A] bg-[#F4D6DC] px-4 text-[15px] font-bold text-crimson"
              >
                Delete
              </button>
            )}
          </ColorPicker>
          {current && confirmDelete && (
            <div role="group" aria-label={`Delete ${current.name}?`} className="pop flex flex-wrap items-center gap-2.5 rounded-2xl border-2 border-[#E86A6A] bg-[#FBE7EA] p-3">
              <p className="min-w-0 flex-[1_1_200px] text-[15px] font-semibold text-crimson">
                Delete {current.name} from your cord colors? Listings using it keep their color.
              </p>
              <div className="flex gap-2">
                <button type="button" autoFocus disabled={busy} onClick={() => remove(current)} className="bubbly h-11 rounded-[14px] bg-crimson px-4 text-[15px] font-bold text-white disabled:opacity-60">
                  Delete color
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="bubbly h-11 rounded-[14px] bg-white px-4 text-[15px] font-bold text-ink">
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
