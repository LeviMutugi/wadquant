import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { NextResponse } from "next/server";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const path = req.nextUrl.pathname;
  const isLoggedIn = !!req.auth;

  const isWorkerApi =
    path.startsWith("/api/jobs") ||
    path.startsWith("/api/quota") ||
    path.startsWith("/api/internal");

  if (isWorkerApi || path.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  if (path.startsWith("/dashboard") && !isLoggedIn) {
    const url = new URL("/", req.nextUrl.origin);
    url.searchParams.set("callbackUrl", path);
    return NextResponse.redirect(url);
  }

  if (path.startsWith("/api/") && !isLoggedIn) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/dashboard/:path*", "/api/:path*"],
};
