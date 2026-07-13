import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import { ensureUserTenant } from "@/lib/tenant";
import { authConfig } from "@/auth.config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, account }) {
      if (user?.id) {
        token.sub = user.id;
        if (user.email) {
          await ensureUserTenant(user.id, user.email);
        }
      }
      if (
        account?.provider === "google" &&
        account.providerAccountId &&
        user?.id
      ) {
        await prisma.user
          .update({
            where: { id: user.id },
            data: { googleId: account.providerAccountId },
          })
          .catch(() => undefined);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        if (session.user.email) {
          await ensureUserTenant(token.sub, session.user.email);
        }
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (user.id && user.email) {
        await ensureUserTenant(user.id, user.email);
      }
    },
  },
});
