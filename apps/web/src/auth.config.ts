import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/**
 * Edge-compatible Auth.js config (no Prisma).
 * Used by middleware; full config with adapter lives in auth.ts.
 */
export const authConfig = {
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  ],
  pages: {
    signIn: "/",
    error: "/",
  },
  session: { strategy: "jwt" },
  callbacks: {
    authorized({ auth, request }) {
      const path = request.nextUrl.pathname;
      const isDashboard = path.startsWith("/dashboard");
      const isWorkerApi =
        path.startsWith("/api/jobs") ||
        path.startsWith("/api/quota") ||
        path.startsWith("/api/internal");
      const isAuthApi = path.startsWith("/api/auth");

      if (isWorkerApi || isAuthApi) return true;
      if (isDashboard) return !!auth;
      if (
        path.startsWith("/api/") &&
        !isWorkerApi &&
        !isAuthApi
      ) {
        return !!auth;
      }
      return true;
    },
  },
  trustHost: true,
} satisfies NextAuthConfig;
