import { fail } from "@/server/errors";

const attempts = new Map<string, { count: number; until: number }>();
const eventAttempts = new Map<string, { count: number; until: number }>();

function clientKey(request: Request) {
  const cloudflareIp = request.headers.get("cf-connecting-ip");
  if (cloudflareIp) return cloudflareIp;
  return process.env.TRUST_PROXY === "true" ? (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim() : "local";
}

export function limitLogin(request: Request) {
  const key = clientKey(request);
  const entry = attempts.get(key);
  if (!entry || entry.until < Date.now()) {
    attempts.set(key, { count: 1, until: Date.now() + 60000 });
    return;
  }
  if (++entry.count > 10) fail(429, "Too many sign-in attempts. Try again in a minute.");
}

export function limitEvents(request: Request) {
  const key = clientKey(request);
  const entry = eventAttempts.get(key);
  if (!entry || entry.until < Date.now()) {
    eventAttempts.set(key, { count: 1, until: Date.now() + 60000 });
    return;
  }
  if (++entry.count > 120) fail(429, "Too many tracking events. Try again shortly.");
}
