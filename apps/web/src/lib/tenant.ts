import { prisma } from "@/lib/db";

/** Ensure the user has a personal tenant; return tenant id. */
export async function ensureUserTenant(userId: string, email: string) {
  const existing = await prisma.tenantMember.findFirst({
    where: { userId },
    include: { tenant: true },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing.tenant;

  const baseSlug =
    email.split("@")[0]?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
    "tenant";
  let slug = baseSlug;
  let n = 0;
  while (await prisma.tenant.findUnique({ where: { slug } })) {
    n += 1;
    slug = `${baseSlug}-${n}`;
  }

  const tenant = await prisma.tenant.create({
    data: {
      name: `${email.split("@")[0]}'s workspace`,
      slug,
      maxBrainAccounts: 1,
      members: {
        create: { userId, role: "OWNER" },
      },
    },
  });
  return tenant;
}

export async function getUserTenantIds(userId: string): Promise<string[]> {
  const memberships = await prisma.tenantMember.findMany({
    where: { userId },
    select: { tenantId: true },
  });
  return memberships.map((m) => m.tenantId);
}

export async function requireTenantAccess(userId: string, tenantId: string) {
  const m = await prisma.tenantMember.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
  });
  return !!m;
}

export async function getPrimaryTenantForUser(userId: string) {
  const m = await prisma.tenantMember.findFirst({
    where: { userId },
    include: { tenant: true },
    orderBy: { createdAt: "asc" },
  });
  return m?.tenant ?? null;
}
