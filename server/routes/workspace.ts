import { json } from "@/server/http/response";
import * as repo from "@/server/repositories";

export function handleWorkspace() {
  return json(repo.workspace());
}
