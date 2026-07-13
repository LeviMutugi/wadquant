import { NextRequest } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

/**
 * GET /api/alphas?status=&limit=
 * List alphas for tenant. metrics/checks are stored as returned from BRAIN — never invented.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  const limit = Math.min(
    Number(req.nextUrl.searchParams.get("limit") ?? 100),
    500
  );

  const alphas = await prisma.alpha.findMany({
    where: {
      tenantId: tenant.id,
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return Response.json({ alphas });
}

/** POST /api/alphas — create draft / inject expression */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const body = z
    .object({
      expression: z.string().min(1),
      settings: z.record(z.unknown()).optional(),
      lineageParentId: z.string().optional(),
      name: z.string().optional(),
    })
    .parse(await req.json());

  const alpha = await prisma.alpha.create({
    data: {
      tenantId: tenant.id,
      expression: body.expression,
      settings: body.settings as Prisma.InputJsonValue | undefined,
      lineageParentId: body.lineageParentId,
      name: body.name,
      status: "DRAFT",
    },
  });
  return Response.json({ alpha });
}
