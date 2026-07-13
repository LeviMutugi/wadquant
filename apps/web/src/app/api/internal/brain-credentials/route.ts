import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { assertWorkerAuth, workerUnauthorized } from "@/lib/worker-auth";

/**
 * GET /api/internal/brain-credentials?brainAccountId=
 * Worker-only: returns decrypted BRAIN email/password for a leased job.
 * Headers: X-Worker-Token
 */
export async function GET(req: NextRequest) {
  if (!assertWorkerAuth(req)) return workerUnauthorized();

  const brainAccountId = req.nextUrl.searchParams.get("brainAccountId");
  if (!brainAccountId) {
    return Response.json({ error: "brainAccountId required" }, { status: 400 });
  }

  const account = await prisma.brainAccount.findUnique({
    where: { id: brainAccountId },
  });
  if (!account) return Response.json({ error: "Not found" }, { status: 404 });

  const password = decryptSecret({
    ciphertext: account.encryptedPassword,
    iv: account.passwordIv,
    authTag: account.passwordAuthTag ?? "",
  });

  return Response.json({
    id: account.id,
    email: account.email,
    password,
    personaStatus: account.personaStatus,
  });
}
