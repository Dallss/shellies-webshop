import "server-only";
import { auth, isAdminEmail } from "@/auth";
import { isStaff } from "./db";

// Who can use the shop admin:
//   admin: the owners, listed in the ADMIN_EMAILS environment variable (managed in Vercel).
//          Everything staff can do, plus Manage accounts.
//   staff: accounts an admin added on /admin/accounts (the staff table).
// Looked up on every request, so removing someone takes effect on their next click.

export type Role = "admin" | "staff";

export async function roleFor(email: string | null | undefined): Promise<Role | null> {
  if (!email) return null;
  if (isAdminEmail(email)) return "admin";
  return (await isStaff(email)) ? "staff" : null;
}

/** The signed-in account and its role, or null if it can't use the admin. */
export async function currentStaff() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  const role = await roleFor(email);
  return email && role ? { email, role } : null;
}
