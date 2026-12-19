import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function token(request: Request) {
  return request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith("formsight_session="))?.slice(18) || "";
}
export function authenticated(request: Request) {
  const value = token(request);
  if (!value) return false;
  return Boolean(db().prepare("SELECT 1 FROM sessions WHERE tokenHash = ? AND expiresAt > ?").get(hash(value), Date.now()));
}
export function login(password: string, request: Request) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !timingSafeEqual(Buffer.from(hash(password)), Buffer.from(hash(expected)))) return null;
  const value = randomBytes(32).toString("hex");
  db().prepare("DELETE FROM sessions WHERE expiresAt <= ?").run(Date.now());
  db().prepare("INSERT INTO sessions VALUES (?, ?)").run(hash(value), Date.now() + 86400000);
  return cookie(value, request, 86400);
}
function cookie(value: string, request: Request, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" || process.env.COOKIE_SECURE === "true";
  return `formsight_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
export function logout(request: Request) {
  db().prepare("DELETE FROM sessions WHERE tokenHash = ?").run(hash(token(request)));
  return cookie("", request, 0);
}
