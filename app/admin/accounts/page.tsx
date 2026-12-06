import { redirect } from "next/navigation";
import { adminEmailList } from "@/auth";
import { listStaff } from "@/lib/db";
import { currentStaff } from "@/lib/roles";
import { AccountsEditor } from "./AccountsEditor";

export const dynamic = "force-dynamic";

// Admins only: add and remove staff. Admins themselves are set in Vercel (ADMIN_EMAILS).
export default async function AccountsAdmin() {
  const me = await currentStaff();
  if (me?.role !== "admin") redirect("/admin/orders");
  return <AccountsEditor me={me.email} admins={adminEmailList()} initialStaff={await listStaff()} />;
}
