import { z } from "zod";
import { fieldTypes, type Form, type Answer } from "@/lib/types";
import { conditionErrors, operators, visibleFieldIds } from "@/lib/forms/conditions";
import { fail } from "@/server/errors";

export const surveyInput = z.object({ name: z.string().trim().min(1).max(200), description: z.string().max(4000).default("") });
export const fieldInput = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  label: z.string().trim().min(1).max(500),
  type: z.enum(fieldTypes),
  required: z.boolean(),
  step: z.number().int().min(1).max(50).optional(),
  hidden: z.boolean().optional(),
  defaultMode: z.enum(["fixed", "open_date"]).optional(),
  defaultValue: z.union([z.string().max(20000), z.number().finite(), z.array(z.string().max(20000)).max(100)]).optional(),
  placeholder: z.string().max(500).optional(),
  helpText: z.string().max(500).optional(),
  stepVisibility: z.object({ match: z.enum(["all", "any"]), conditions: z.array(z.object({ fieldId: z.string(), operator: z.enum(operators), value: z.string().max(500).optional(), valueType: z.literal("date").optional() })).min(1).max(100) }).optional(),
  visibility: z.object({ match: z.enum(["all", "any"]), conditions: z.array(z.object({ fieldId: z.string(), operator: z.enum(operators), value: z.string().max(500).optional(), valueType: z.literal("date").optional() })).min(1).max(100) }).optional(),
  options: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
}).refine(f => !["select", "radio", "checkbox"].includes(f.type) || Boolean(f.options?.length), "Choice fields need options.");
export const formInput = z.object({
  surveyId: z.string().min(1), title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).default(""), fields: z.array(fieldInput).min(1).max(200),
  version: z.number().int().optional(),
}).refine(f => new Set(f.fields.map(q => q.id)).size === f.fields.length, "Question IDs must be unique.")
.superRefine((f, ctx) => {
  for (const message of conditionErrors(f.fields)) ctx.addIssue({ code: "custom", message });
  for (const field of f.fields) {
    if (field.type === "geolocation" && (field.hidden || field.defaultValue !== undefined || field.defaultMode)) ctx.addIssue({ code: "custom", message: `${field.label}: current location must be collected from the respondent.` });
    if (field.defaultMode === "open_date" && !["date", "datetime"].includes(field.type)) ctx.addIssue({ code: "custom", message: `${field.label}: form open date requires a date or date and time field.` });
    if (field.hidden && field.defaultMode !== "open_date" && (field.defaultValue === undefined || field.defaultValue === "" || Array.isArray(field.defaultValue) && !field.defaultValue.length)) ctx.addIssue({ code: "custom", message: `${field.label}: hidden fields need a default value.` });
    if (field.defaultValue !== undefined && field.defaultValue !== "" && field.defaultMode !== "open_date") {
      try { validateAnswers({ ...f, fields: [{ ...field, hidden: false, visibility: undefined, stepVisibility: undefined, defaultValue: undefined }] } as Form, { [field.id]: field.defaultValue }); }
      catch { ctx.addIssue({ code: "custom", message: `${field.label}: default value is invalid for this field.` }); }
    }
    if (field.visibility && field.visibility.conditions.some(c => { const source = f.fields.find(q => q.id === c.fieldId); return source && !source.hidden && (source.step || 1) > (field.step || 1); })) ctx.addIssue({ code: "custom", message: `${field.label}: conditional questions must depend on this step or an earlier step.` });
  }
});

export function validateAnswers(form: Form, input: unknown): Record<string, Answer> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail(400, "Invalid answers.");
  const values = { ...input as Record<string, unknown> };
  for (const field of form.fields) if (field.hidden) {
    if (field.defaultMode !== "open_date") values[field.id] = field.defaultValue;
    else if (values[field.id] === undefined) values[field.id] = field.type === "date" ? new Date().toISOString().slice(0, 10) : new Date().toISOString().slice(0, 16);
  }
  const answers: Record<string, Answer> = {};
  const visible = visibleFieldIds(form.fields, values as Record<string, Answer>);
  for (const field of form.fields) {
    if (!field.hidden && !visible.has(field.id)) continue;
    const value = values[field.id];
    if (value === undefined || value === null || value === "" || (Array.isArray(value) && (!value.length || (field.type === "date_range" && value.every(v => v === ""))))) {
      if (field.required) fail(400, `${field.label} is required.`);
      continue;
    }
    if (field.type === "image" || field.type === "images") {
      const images = field.type === "image" ? [value] : value;
      if (!Array.isArray(images) || !images.length || images.length > (field.type === "image" ? 1 : 4)) fail(400, `Invalid ${field.label}.`);
      for (const image of images as unknown[]) {
        if (typeof image !== "string" || image.length > 1400000) fail(400, `Invalid image in ${field.label}.`);
        const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image as string);
        if (!match) fail(400, `Invalid image in ${field.label}.`);
        const bytes = Buffer.from(match![2], "base64");
        const valid = match![1] === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : match![1] === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.subarray(0,4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "WEBP";
        if (!valid || bytes.length > 1024 * 1024 || bytes.toString("base64") !== match![2]) fail(400, `Invalid image in ${field.label}.`);
      }
      answers[field.id] = field.type === "image" ? (images as string[])[0] : images as string[];
    } else if (field.type === "date_range") {
      if (!Array.isArray(value) || value.length !== 2 || !value.every(v => typeof v === "string" && validDate(v)) || value[0] > value[1]) fail(400, `Enter a valid date range for ${field.label}.`);
      answers[field.id] = value as string[];
    } else if (field.type === "checkbox") {
      if (!Array.isArray(value) || !value.every(v => typeof v === "string" && field.options?.includes(v))) fail(400, `Invalid ${field.label}.`);
      answers[field.id] = [...new Set(value as string[])];
    } else if (field.type === "rating" || field.type === "number") {
      const number = Number(value);
      if (typeof value === "boolean" || Array.isArray(value) || !Number.isFinite(number) ||
        (field.type === "rating" && (!Number.isInteger(number) || number < 1 || number > 5))) fail(400, `Invalid ${field.label}.`);
      answers[field.id] = number;
    } else {
      if (typeof value !== "string" || value.length > 20000) fail(400, `Invalid ${field.label}.`);
      const text = (value as string).trim();
      if (field.required && !text) fail(400, `${field.label} is required.`);
      if (["select", "radio"].includes(field.type) && !field.options?.includes(text)) fail(400, `Invalid ${field.label}.`);
      if (field.type === "email" && !z.string().email().safeParse(text).success) fail(400, `Invalid ${field.label}.`);
      if (field.type === "geolocation") {
        const coords = /^(?:[^|\r\n]{1,500} \| )?(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(text);
        if (!coords || Number(coords[1]) < -90 || Number(coords[1]) > 90 || Number(coords[2]) < -180 || Number(coords[2]) > 180) fail(400, `Invalid ${field.label}.`);
      }
      if (field.type === "phone" && (!/^\+?[0-9 ()-]+$/.test(text) || text.replace(/\D/g, "").length < 7 || text.replace(/\D/g, "").length > 15)) fail(400, `Invalid ${field.label}.`);
      if (field.type === "datetime" && (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(text) || !validDate(text.slice(0, 10)))) fail(400, `Invalid ${field.label}.`);
      if (field.type === "date" && !validDate(text)) fail(400, `Invalid ${field.label}.`);
      answers[field.id] = text;
    }
  }
  return answers;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
