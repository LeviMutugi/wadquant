import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

/**
 * GET /api/settings
 * Response: tenant info, seat caps, feature flags
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const [brainCount, llmCount, alphaCount] = await Promise.all([
    prisma.brainAccount.count({ where: { tenantId: tenant.id } }),
    prisma.llmKey.count({ where: { tenantId: tenant.id } }),
    prisma.alpha.count({ where: { tenantId: tenant.id } }),
  ]);

  return Response.json({
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      maxBrainAccounts: tenant.maxBrainAccounts,
    },
    usage: {
      brainAccounts: brainCount,
      llmKeys: llmCount,
      alphas: alphaCount,
    },
    flags: {
      brainMock: process.env.BRAIN_MOCK === "1" || process.env.BRAIN_MOCK === "true",
      autoSubmitDefault: false,
      paceToLimitMinusOne: true,
    },
    user: {
      id: session!.user.id,
      email: session!.user.email,
      name: session!.user.name,
      image: session!.user.image,
    },
  });
}
