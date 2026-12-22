import { z } from "zod";
import { authenticated, login, logout } from "@/server/auth";
import { fail } from "@/server/errors";
import { limitLogin } from "@/server/http/rate-limit";
import { json, readBody } from "@/server/http/response";

export async function handleSession(request: Request, method: string) {
  if (method === "GET") return json({ authenticated: await authenticated(request) });
  if (method === "POST") {
    limitLogin(request);
    const input = z.object({ password: z.string().max(1000) }).parse(await readBody(request));
    const cookie = await login(input.password, request);
    if (!cookie) fail(401, "Invalid password or admin sign-in is not configured.");
    return json({ ok: true }, 200, { "Set-Cookie": cookie });
  }
  if (method === "DELETE") return json({ ok: true }, 200, { "Set-Cookie": await logout(request) });
}
