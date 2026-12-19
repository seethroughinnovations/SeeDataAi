import { db } from "@/server/db";
import { json } from "@/server/http/response";

export function handleHealth() {
  db().prepare("SELECT 1").get();
  return json({ status: "ok" });
}
