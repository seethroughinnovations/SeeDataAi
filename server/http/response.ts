import { fail } from "@/server/errors";

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export async function readBody(request: Request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 8000000) fail(413, "Request is too large.");
  try { return await request.json(); } catch { return fail(400, "Invalid JSON."); }
}
