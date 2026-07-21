import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

/**
 * POST /api/brain/connect
 * Body: { email: string, password: string, label?: string }
 * Response: { id, email, label, personaStatus }
 * Encrypts password with AES-256-GCM and stores it. No BRAIN session or
 * biometric/persona check happens here — that only happens per pipeline
 * run, the first time this account is actually used (see PIPELINE_RUN
 * handling in the worker), so a saved-but-unused account never nags for
 * biometrics it doesn't need yet.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = z
    .object({
      email: z.string().email(),
      password: z.string().min(1),
      label: z.string().optional(),
    })
    .parse(await req.json());

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) {
    return Response.json({ error: "No tenant" }, { status: 400 });
  }

  const count = await prisma.brainAccount.count({
    where: { tenantId: tenant.id },
  });
  const existing = await prisma.brainAccount.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email: body.email } },
  });

  if (!existing && count >= tenant.maxBrainAccounts) {
    return Response.json(
      {
        error: `Seat limit reached (maxBrainAccounts=${tenant.maxBrainAccounts})`,
      },
      { status: 403 }
    );
  }

  const enc = encryptSecret(body.password);

  const account = existing
    ? await prisma.brainAccount.update({
        where: { id: existing.id },
        data: {
          label: body.label ?? existing.label,
          encryptedPassword: enc.ciphertext,
          passwordIv: enc.iv,
          passwordAuthTag: enc.authTag,
          personaStatus: "NOT_STARTED",
          lastAuthError: null,
        },
      })
    : await prisma.brainAccount.create({
        data: {
          tenantId: tenant.id,
          email: body.email,
          label: body.label,
          encryptedPassword: enc.ciphertext,
          passwordIv: enc.iv,
          passwordAuthTag: enc.authTag,
          personaStatus: "NOT_STARTED",
        },
      });

  return Response.json({
    id: account.id,
    email: account.email,
    label: account.label,
    personaStatus: account.personaStatus,
  });
}
