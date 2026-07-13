import { NextRequest } from "next/server";

/** Validate X-Worker-Token header against WORKER_TOKEN env. */
export function assertWorkerAuth(req: NextRequest): boolean {
  const token = process.env.WORKER_TOKEN;
  if (!token) return false;
  const header = req.headers.get("x-worker-token");
  return header === token;
}

export function workerUnauthorized() {
  return Response.json({ error: "Unauthorized worker" }, { status: 401 });
}

export function isBrainMock(): boolean {
  return process.env.BRAIN_MOCK === "1" || process.env.BRAIN_MOCK === "true";
}
