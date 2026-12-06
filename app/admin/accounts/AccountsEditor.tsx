"use client";

import { useState } from "react";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { PageTitle, Pill, Toast, inputClass, labelClass, primaryBtn } from "@/components/admin/ui";
import type { StaffMember } from "@/lib/db";
import { addStaffAction, removeStaffAction } from "../actions";

const removeBtn = "bubbly h-11 rounded-[14px] border-2 border-[#E86A6A] bg-[#F4D6DC] px-4 text-[15px] font-bold text-crimson";

function addedOn(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" });
}

export function AccountsEditor({ me, admins, initialStaff }: { me: string; admins: string[]; initialStaff: StaffMember[] }) {
  const [staff, setStaff] = useState(initialStaff);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const adminSet = new Set(admins);
  const staffOnly = staff.filter((s) => !adminSet.has(s.email));

  function add(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    if (adminSet.has(clean)) {
      setToast(`${clean} is already an admin.`);
      return;
    }
    setBusy(true);
    setToast("");
    addStaffAction(clean)
      .then((list) => {
        setStaff(list);
        setEmail("");
        setToast(`${clean} is now staff. They can sign in with Google and open the shop admin.`);
      })
      .catch((err: Error) => setToast(err.message.includes("email") ? err.message : "Couldn't add that account. Check your connection and try again."))
      .finally(() => setBusy(false));
  }

  function remove(target: string) {
    setBusy(true);
    setToast("");
    removeStaffAction(target)
      .then((list) => {
        setStaff(list);
        setToast(`${target} no longer has access.`);
      })
      .catch(() => setToast("Couldn't remove that account. Check your connection and try again."))
      .finally(() => setBusy(false));
  }

  return (
    <>
      <Toast message={toast} />
      <PageTitle title="Accounts" intro="Choose which Google accounts can use the shop admin." />

      <section className="rise rise-2 flex flex-col gap-4 rounded-[28px] bg-white p-5 shadow-[0_10px_30px_rgba(0,64,160,0.06)] sm:p-7">
        <h2 className="font-display text-2xl font-extrabold text-navy">Add staff</h2>
        <p className="text-[15px] text-muted">
          Staff can manage orders, listings, posts and the homepage. They can&apos;t change who has access.
        </p>
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-[1_1_260px] flex-col gap-2">
            <span className={labelClass}>Google account email</span>
            <input
              type="email"
              required
              autoComplete="off"
              placeholder="name@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </label>
          <button type="submit" disabled={busy} className={`${primaryBtn} disabled:opacity-60`}>
            Add staff
          </button>
        </form>
      </section>

      <section className="rise rise-3 flex flex-col gap-3 rounded-[28px] bg-white p-5 shadow-[0_10px_30px_rgba(0,64,160,0.06)] sm:p-7">
        <h2 className="font-display text-2xl font-extrabold text-navy">Staff</h2>
        {staffOnly.length === 0 ? (
          <p className="text-[15px] text-muted">No staff yet. Add a Google account above.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[#E6EBF3]">
            {staffOnly.map((s) => (
              <li key={s.email} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block break-all font-semibold">{s.email}</span>
                  <span className="text-[13px] text-muted">Added {addedOn(s.addedAt)}{s.addedBy ? ` by ${s.addedBy}` : ""}</span>
                </span>
                <ConfirmButton
                  label="Remove"
                  question={`Remove ${s.email}? They'll lose access to the shop admin right away.`}
                  confirmLabel="Remove access"
                  className={removeBtn}
                  disabled={busy}
                  onConfirm={() => remove(s.email)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rise rise-4 flex flex-col gap-3 rounded-[28px] bg-white p-5 shadow-[0_10px_30px_rgba(0,64,160,0.06)] sm:p-7">
        <h2 className="font-display text-2xl font-extrabold text-navy">Admins</h2>
        <p className="text-[15px] text-muted">
          Admins can do everything staff can, plus manage accounts. They&apos;re set in Vercel (the ADMIN_EMAILS setting), not here, so no one can lock the owners out.
        </p>
        <ul className="flex flex-col divide-y divide-[#E6EBF3]">
          {admins.map((a) => (
            <li key={a} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="break-all font-semibold">{a}</span>
              <Pill className="bg-navy text-white">{a === me ? "Admin (you)" : "Admin"}</Pill>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
