import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";
import { enqueueJob } from "@/lib/jobs";

/**
 * GET /api/knowledge — list KB docs
 * POST /api/knowledge — multipart upload (txt/md/pdf)
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const docs = await prisma.knowledgeDoc.findMany({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "desc" },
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

  const doc = await prisma.knowledgeDoc.create({
    data: {
      tenantId: tenant.id,
      filename: file.name,
      kind,
      storagePath,
      contentHash,
      status: "UPLOADED",
      hashes: { contentHash },
    },
  });

  await enqueueJob({
    tenantId: tenant.id,
    type: "KB_EXTRACT",
    payload: {
      knowledgeDocId: doc.id,
      tenantId: tenant.id,
      filename: file.name,
      kind,
    },
  });

  return Response.json({ doc });
}
