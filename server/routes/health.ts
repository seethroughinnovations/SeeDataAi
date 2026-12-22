import { db } from "@/server/db";
import { json } from "@/server/http/response";

export async function handleHealth() {
  await (await db()).prepare("SELECT 1").get();
  return json({ status: "ok" });
}
