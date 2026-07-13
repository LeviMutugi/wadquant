/**
 * Optional seed for demo UI without real BRAIN credentials.
 * Usage: pnpm db:seed  (requires DATABASE_URL + CREDENTIALS_ENCRYPTION_KEY)
 */
import { PrismaClient } from "@prisma/client";
import { createCipheriv, randomBytes } from "crypto";

const prisma = new PrismaClient();

function encrypt(plaintext: string) {
  const hex = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error("CREDENTIALS_ENCRYPTION_KEY must be 64 hex chars");
  }
  const key = Buffer.from(hex, "hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

async function main() {
  const email = "demo@wadquant.local";
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        name: "Demo Consultant",
        googleId: "demo-google-id",
      },
    });
  }

  let tenant = await prisma.tenant.findUnique({ where: { slug: "demo" } });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        name: "Demo Workspace",
        slug: "demo",
        maxBrainAccounts: 1,
        members: { create: { userId: user.id, role: "OWNER" } },
      },
    });
  }

  const enc = encrypt("demo-password-not-real");
  let brain = await prisma.brainAccount.findUnique({
    where: {
      tenantId_email: { tenantId: tenant.id, email: "brain.demo@example.com" },
    },
  });
  if (!brain) {
    brain = await prisma.brainAccount.create({
      data: {
        tenantId: tenant.id,
        email: "brain.demo@example.com",
        label: "demo",
        encryptedPassword: enc.ciphertext,
        passwordIv: enc.iv,
        passwordAuthTag: enc.authTag,
        personaStatus: "COMPLETED",
        lastAuthAt: new Date(),
      },
    });
  }

  await prisma.quotaSnapshot.create({
    data: {
      tenantId: tenant.id,
      brainAccountId: brain.id,
      remaining: 4321,
      limit: 5000,
      resetAt: new Date(Date.now() + 86400000),
    },
  });

  const parent = await prisma.alpha.create({
    data: {
      tenantId: tenant.id,
      expression: "rank(ts_delta(close, 5))",
      status: "PASSED",
      brainAlphaId: "demo-alpha-1",
      hash: "seed-hash-1",
      metrics: { sharpe: 1.42, fitness: 1.1, turnover: 0.22 },
      checks: {
        LOW_SHARPE: { result: "PASS" },
        HIGH_TURNOVER: { result: "PASS" },
        CONCENTRATED_WEIGHT: { result: "PASS" },
      },
      settings: {
        region: "USA",
        universe: "TOP3000",
        delay: 1,
        decay: 0,
        neutralization: "INDUSTRY",
        language: "FASTEXPR",
      },
      pnlVector: [0.01, -0.02, 0.015, 0.003, -0.001],
    },
  });

  await prisma.alpha.create({
    data: {
      tenantId: tenant.id,
      expression: "rank(ts_delta(close, 10))",
      status: "FAILED",
      brainAlphaId: "demo-alpha-2",
      lineageParentId: parent.id,
      hash: "seed-hash-2",
      metrics: { sharpe: 0.4, fitness: 0.3, turnover: 0.55 },
      checks: {
        LOW_SHARPE: { result: "FAIL" },
        HIGH_TURNOVER: { result: "FAIL" },
      },
      settings: {
        region: "USA",
        universe: "TOP3000",
        delay: 1,
        decay: 2,
        neutralization: "SUBINDUSTRY",
        language: "FASTEXPR",
      },
    },
  });

  const run = await prisma.pipelineRun.create({
    data: {
      tenantId: tenant.id,
      brainAccountId: brain.id,
      status: "COMPLETED",
      autoSubmit: true,
      reviewBeforeSubmit: false,
      progressPercent: 100,
      progressMessage: "Seeded demo run",
      startedAt: new Date(Date.now() - 3600000),
      finishedAt: new Date(),
      config: {
        settings: {
          region: "USA",
          universe: "TOP3000",
          delay: 1,
          decay: 0,
          neutralization: "INDUSTRY",
          language: "FASTEXPR",
          instrumentType: "EQUITY",
        },
        maxSimulations: 50,
        paceToLimitMinusOne: true,
        generationMethods: ["LLM", "TEMPLATE"],
      },
    },
  });

  await prisma.job.create({
    data: {
      tenantId: tenant.id,
      type: "PIPELINE_RUN",
      status: "COMPLETED",
      pipelineRunId: run.id,
      payload: {
        pipelineRunId: run.id,
        brainAccountId: brain.id,
        tenantId: tenant.id,
        mock: true,
      },
      progressPct: 100,
    },
  });

  console.log("Seeded demo tenant:", tenant.slug);
  console.log("Demo user email (for reference):", email);
  console.log("Note: Google OAuth still required to sign into the UI.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
