import { NextRequest } from "next/server";
import { z } from "zod";
import { exec } from "child_process";
import path from "path";
import fs from "fs";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

const RunBodySchema = z.object({
  code: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  try {
    const { code } = RunBodySchema.parse(await req.json());

    // Resolve python paths
    const workspaceRoot = "d:/Shi/my_shi/Skepsi/Wadquant";
    const venvPythonPath = path.join(workspaceRoot, "apps/worker/.venv/Scripts/python.exe");
    const pythonCmd = fs.existsSync(venvPythonPath) ? `"${venvPythonPath}"` : "python";
    const sandboxScript = path.join(workspaceRoot, "apps/worker/wadquant_worker/pipeline/sandbox.py");

    return new Promise<Response>((resolve) => {
      // Spawn python evaluation process
      const child = exec(`${pythonCmd} "${sandboxScript}"`, { cwd: workspaceRoot }, (err, stdout, stderr) => {
        if (err) {
          resolve(
            Response.json({
              stdout: stdout || "",
              stderr: stderr || err.message || "Failed to execute Python sandbox.",
              plots: [],
            })
          );
          return;
        }

        try {
          const result = JSON.parse(stdout.trim());
          resolve(Response.json(result));
        } catch (parseErr) {
          resolve(
            Response.json({
              stdout: stdout || "",
              stderr: `Failed to parse Python result: ${stderr || ""}\n${(parseErr as Error).message}`,
              plots: [],
            })
          );
        }
      });

      // Write code payload to python stdin
      if (child.stdin) {
        child.stdin.write(code);
        child.stdin.end();
      }
    });

  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Internal Server Error" },
      { status: 500 }
    );
  }
}
