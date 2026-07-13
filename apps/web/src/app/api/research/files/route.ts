import { NextRequest } from "next/server";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { requireSession } from "@/lib/session";
import { getPrimaryTenantForUser } from "@/lib/tenant";

const workspaceRoot = "d:/Shi/my_shi/Skepsi/Wadquant";

const SaveFileSchema = z.object({
  filename: z.string().min(1),
  content: z.string(),
});

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  const searchParams = req.nextUrl.searchParams;
  const filePathParam = searchParams.get("path");

  // Read single file contents
  if (filePathParam) {
    try {
      const targetPath = path.normalize(path.join(workspaceRoot, filePathParam));
      // Security check: ensure path is within workspace root
      if (!targetPath.startsWith(path.normalize(workspaceRoot))) {
        return Response.json({ error: "Forbidden path" }, { status: 403 });
      }

      if (!fs.existsSync(targetPath)) {
        return Response.json({ error: "File not found" }, { status: 404 });
      }

      const content = fs.readFileSync(targetPath, "utf-8");
      return Response.json({
        filename: path.basename(targetPath),
        path: path.relative(workspaceRoot, targetPath).replace(/\\/g, "/"),
        content,
      });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to read file" },
        { status: 500 }
      );
    }
  }

  // List all research files in the workspace root
  try {
    const files = fs.readdirSync(workspaceRoot);
    const researchFiles = files
      .filter((file) => {
        const ext = path.extname(file).toLowerCase();
        return ext === ".ipynb" || (ext === ".py" && file !== "ace_lib.py" && file !== "helpful_functions.py");
      })
      .map((file) => {
        const fullPath = path.join(workspaceRoot, file);
        const stats = fs.statSync(fullPath);
        return {
          filename: file,
          path: file,
          sizeBytes: stats.size,
          updatedAt: stats.mtime.toISOString(),
        };
      });

    return Response.json({ files: researchFiles });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to list files" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const tenant = await getPrimaryTenantForUser(session!.user.id);
  if (!tenant) return Response.json({ error: "No tenant" }, { status: 400 });

  try {
    const { filename, content } = SaveFileSchema.parse(await req.json());
    
    // Ensure filename is safe (no parent directory traversal)
    const baseName = path.basename(filename);
    const targetPath = path.normalize(path.join(workspaceRoot, baseName));
    
    fs.writeFileSync(targetPath, content, "utf-8");
    return Response.json({
      success: true,
      filename: baseName,
      path: baseName,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to save file" },
      { status: 500 }
    );
  }
}
