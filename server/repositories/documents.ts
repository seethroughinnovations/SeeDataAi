import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { fail } from "@/server/errors";
import type { DocumentBlock, WorkspaceDocument } from "@/lib/types";

export async function getDocument(id: string): Promise<WorkspaceDocument> {
  const row = await (await db()).prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!row) return fail(404, "Document not found.");
  return { ...row, blocks: JSON.parse(String(row.blocks)) } as unknown as WorkspaceDocument;
}
export async function listDocuments(): Promise<WorkspaceDocument[]> {
  return (await (await db()).prepare("SELECT * FROM documents ORDER BY updatedAt DESC, id").all()).map(row => ({ ...row, blocks: JSON.parse(String(row.blocks)) })) as unknown as WorkspaceDocument[];
}
export async function createDocument(title: string): Promise<WorkspaceDocument> {
  const id = randomUUID(), now = new Date().toISOString();
  await (await db()).prepare("INSERT INTO documents VALUES (?, ?, ?, 1, ?, ?)").run(id, title, "[]", now, now);
  return getDocument(id);
}
export async function updateDocument(id: string, title: string, blocks: DocumentBlock[], version: number): Promise<WorkspaceDocument> {
  const result = await (await db()).prepare("UPDATE documents SET title = ?, blocks = ?, version = version + 1, updatedAt = ? WHERE id = ? AND version = ?")
    .run(title, JSON.stringify(blocks), new Date().toISOString(), id, version);
  if (!result.changes) { await getDocument(id); fail(409, "This document changed in another tab. Your edits are still here; copy them before reloading."); }
  return getDocument(id);
}
export async function appendDocumentBlock(id: string, block: DocumentBlock, version: number): Promise<WorkspaceDocument> {
  const document = await getDocument(id);
  if (document.version !== version) fail(409, "This document changed. Refresh the document list and try again.");
  return updateDocument(id, document.title, [...document.blocks, block], version);
}
