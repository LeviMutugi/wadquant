import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";
import { decryptSecret } from "@/lib/crypto";

/**
 * GET /api/internal/llm-keys?tenantId=&provider=
 * Worker-only: decrypt BYOK keys for generation.
 * Headers: X-Worker-Token
 */
export async function GET(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();

  const tenantId = req.nextUrl.searchParams.get("tenantId");
  if (!tenantId) {
    return Response.json({ error: "tenantId required" }, { status: 400 });
  }
  const provider = req.nextUrl.searchParams.get("provider") ?? undefined;

  const keys = await prisma.llmKey.findMany({
    where: {
      tenantId,
      ...(provider ? { provider } : {}),
    },
  });

  return Response.json({
    keys: keys.map((k) => ({
      id: k.id,
      provider: k.provider,
      label: k.label,
      baseUrl: k.baseUrl,
      apiKey: decryptSecret({
        ciphertext: k.encryptedKey,
        iv: k.keyIv,
        authTag: k.keyAuthTag ?? "",
      }),
    })),
  });
}
