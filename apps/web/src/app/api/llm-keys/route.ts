import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { LlmProviderSchema, LLM_PROVIDER_INFO } from "@wadquant/shared";

/**
 * GET /api/llm-keys — list keys (never returns plaintext)
 * POST /api/llm-keys — create/update BYOK key
 *   Body: { provider, key, label?, baseUrl? }
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const keys = await prisma.llmKey.findMany({
    where: { tenantId: tenant.id },
    select: {
      id: true,
      provider: true,
      label: true,
      baseUrl: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return Response.json({
    keys,
    providers: LLM_PROVIDER_INFO,
  });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const body = z
    .object({
      provider: LlmProviderSchema,
      key: z.string().min(1),
      label: z.string().default("default"),
      baseUrl: z.string().url().optional().or(z.literal("")),
    })
    .parse(await req.json());

  const enc = encryptSecret(body.key);
  const existing = await prisma.llmKey.findFirst({
    where: {
      tenantId: tenant.id,
      provider: body.provider,
      label: body.label,
    },
  });

  const row = existing
    ? await prisma.llmKey.update({
        where: { id: existing.id },
        data: {
          encryptedKey: enc.ciphertext,
          keyIv: enc.iv,
          keyAuthTag: enc.authTag,
          baseUrl: body.baseUrl || null,
        },
      })
    : await prisma.llmKey.create({
        data: {
          tenantId: tenant.id,
          provider: body.provider,
          label: body.label,
          encryptedKey: enc.ciphertext,
          keyIv: enc.iv,
          keyAuthTag: enc.authTag,
          baseUrl: body.baseUrl || null,
        },
      });

  return Response.json({
    key: {
      id: row.id,
      provider: row.provider,
      label: row.label,
      baseUrl: row.baseUrl,
    },
  });
}
