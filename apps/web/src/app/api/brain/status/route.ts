import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

/**
 * GET /api/brain/status
 * Response: {
 *   accounts: [{ id, email, label, personaStatus, lastAuthAt }],
 *   maxBrainAccounts: number,
 *   seatUsed: number
 * }
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) {
    return Response.json({ error: "No tenant" }, { status: 400 });
  }

  const accounts = await prisma.brainAccount.findMany({
    where: { tenantId: tenant.id },
    select: {
      id: true,
      email: true,
      label: true,
      personaStatus: true,
      lastAuthAt: true,
      lastAuthError: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });

  return Response.json({
    accounts,
    maxBrainAccounts: tenant.maxBrainAccounts,
    seatUsed: accounts.length,
  });
}
