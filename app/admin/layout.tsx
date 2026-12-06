import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { listCollections, listCordColors, listOrders, listPosts, listProducts } from "@/lib/db";
import { AdminProvider } from "@/lib/admin-store";
import { roleFor } from "@/lib/roles";
import { TAB_BAR_SPACE } from "@/components/TabBar";
import { AdminSidebar } from "./AdminSidebar";

export const metadata: Metadata = { title: "Shop admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Middleware only checks that someone is signed in; this is where admin/staff access is decided.
  const session = await auth();
  if (!session?.user) redirect("/login?next=/admin");
  const role = await roleFor(session.user.email);
  if (!role) redirect("/not-allowed");

  const [orders, products, collections, cordColors, posts] = await Promise.all([listOrders(), listProducts(), listCollections(), listCordColors(), listPosts()]);

  return (
    <AdminProvider initial={{ orders, products, collections, cordColors, posts }}>
      <div className="flex min-h-screen flex-col bg-ice text-ink md:flex-row">
        <AdminSidebar role={role} />
        <main className={`min-w-0 flex-1 px-4 pt-5 sm:px-[clamp(20px,3vw,40px)] sm:pt-[clamp(20px,3vw,40px)] md:pb-[clamp(20px,3vw,40px)] ${TAB_BAR_SPACE}`}>
          <div className="mx-auto flex max-w-[1160px] flex-col gap-5 sm:gap-6">{children}</div>
        </main>
      </div>
    </AdminProvider>
  );
}
