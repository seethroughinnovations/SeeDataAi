import { z } from "zod";
import { fail } from "@/server/errors";
import { limitEvents } from "@/server/http/rate-limit";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { validateAnswers } from "@/server/validation";

export async function handlePublic(request: Request, method: string, id: string, action?: string) {
  const form = await repo.getForm(id);
  if (action === "event" && method === "POST") {
    limitEvents(request);
    const input = z.object({
      type: z.enum(["view", "start"]),
      visitorKey: z.string().max(100).optional(),
      referrer: z.string().max(500).optional(),
      utmSource: z.string().max(100).optional(),
      utmMedium: z.string().max(100).optional(),
      utmCampaign: z.string().max(100).optional(),
    }).parse(await readBody(request));
    return json(await repo.insertLinkEvent(form, {
      ...input,
      userAgent: request.headers.get("user-agent") || "",
    }), 201);
  }
  if (method === "GET") return json(form);
  if (method === "POST") {
    const input = z.object({
      answers: z.unknown(),
      version: z.number(),
      visitorKey: z.string().max(100).optional(),
      referrer: z.string().max(500).optional(),
      utmSource: z.string().max(100).optional(),
      utmMedium: z.string().max(100).optional(),
      utmCampaign: z.string().max(100).optional(),
    }).parse(await readBody(request));
    if (input.version !== form.version) fail(409, "This form changed. Reload it before submitting.");
    return json(await repo.insertResponse(form, validateAnswers(form, input.answers), undefined, {
      visitorKey: input.visitorKey,
      referrer: input.referrer,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      userAgent: request.headers.get("user-agent") || "",
    }), 201);
  }
}
