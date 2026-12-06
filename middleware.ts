import { NextResponse } from "next/server";
import { auth } from "@/auth";

// /admin, /account and /checkout need a signed-in account. Whether that account is admin or staff
// is checked by app/admin/layout.tsx and every admin action (lib/roles.ts), since staff live in
// the database and the middleware shouldn't hit it on every request.
export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  if (!req.auth?.user) {
    const login = new URL("/login", req.nextUrl);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
});

export const config = { matcher: ["/admin/:path*", "/account/:path*", "/checkout/:path*"] };
