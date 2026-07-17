import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { extractText } from "@/lib/kb-extract";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15MB

/**
 * GET /api/knowledge — list KB docs
 * POST /api/knowledge — upload + synchronously extract (txt/md/pdf)
 *
 * Extraction runs inline (not via the job queue): the worker is a separate
 * process/host with no access to this app's local `uploads/` filesystem, so
 * text must be pulled from the buffer while it's still in memory here.
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const docs = await prisma.knowledgeDoc.findMany({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      filename: true,
      kind: true,
      contentHash: true,
      extractedSummaries: true,
      status: true,
      createdAt: true,
      // extractedText omitted — can be up to 200KB per doc, not needed for the list view
    },
  });
  return Response.json({ docs });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "file required" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "File too large (max 15MB)" }, { status: 400 });
  }

  const name = file.name.toLowerCase();
  let kind: "TXT" | "MD" | "PDF";
  if (name.endsWith(".pdf")) kind = "PDF";
  else if (name.endsWith(".md") || name.endsWith(".markdown")) kind = "MD";
  else if (name.endsWith(".txt")) kind = "TXT";
  else {
    return Response.json(
      { error: "Only .txt, .md, .pdf supported" },
      { status: 400 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const contentHash = createHash("sha256").update(buf).digest("hex");
  const uploadDir = path.join(process.cwd(), "uploads", tenant.id);
  await mkdir(uploadDir, { recursive: true });
  const storagePath = path.join(uploadDir, `${Date.now()}-${file.name}`);
  await writeFile(storagePath, buf);

  let status: "READY" | "FAILED" = "READY";
  let extractedText: string | null = null;
  let extractedSummaries: Prisma.InputJsonValue = { contentHash };
  try {
    const result = await extractText(buf, kind);
    extractedText = result.text;
    extractedSummaries = {
      contentHash,
      charCount: result.charCount,
      truncated: result.truncated,
    };
  } catch (e) {
    status = "FAILED";
    extractedSummaries = {
      contentHash,
      error: e instanceof Error ? e.message : "Extraction failed",
    };
  }

  const doc = await prisma.knowledgeDoc.create({
    data: {
      tenantId: tenant.id,
      filename: file.name,
      kind,
      storagePath,
      contentHash,
      extractedText,
      extractedSummaries,
      hashes: { contentHash },
      status,
    },
  });

  return Response.json({ doc });
}
