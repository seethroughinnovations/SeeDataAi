import { json } from "@/server/http/response";
import * as repo from "@/server/repositories";

export async function handleWorkspace() {
  return json(await repo.workspace());
}
