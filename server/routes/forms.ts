import { fail } from "@/server/errors";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { formInput } from "@/server/validation";
import type { Form } from "@/lib/types";

export async function handleForms(request: Request, method: string, id?: string) {
  if (method === "POST" || method === "PUT") {
    const input = formInput.parse(await readBody(request));
    if (method === "PUT" && (!id || !input.version)) fail(400, "Form version is required.");
    return json(await repo.saveForm(input as Form, method === "PUT" ? id : undefined));
  }
  if (method === "DELETE" && id) { await repo.deleteEntity("forms", id); return json({ ok: true }); }
}
