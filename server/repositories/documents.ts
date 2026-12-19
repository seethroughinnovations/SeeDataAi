import { randomUUID } from "node:crypto";
import { db, transaction } from "@/server/db";
import { fail } from "@/server/errors";
import type { DocumentBlock, WorkspaceDocument } from "@/lib/types";

export function getDocument(id: string): WorkspaceDocument {
  const row = db().prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!row) return fail(404, "Document not found.");
  return { ...row, blocks: JSON.parse(String(row.blocks)) } as unknown as WorkspaceDocument;
}
export function listDocuments(): WorkspaceDocument[] {
  return db().prepare("SELECT * FROM documents ORDER BY updatedAt DESC, id").all().map(row => ({ ...row, blocks: JSON.parse(String(row.blocks)) })) as unknown as WorkspaceDocument[];
}
export function createDocument(title: string): WorkspaceDocument {
  const id = randomUUID(), now = new Date().toISOString();
  db().prepare("INSERT INTO documents VALUES (?, ?, ?, 1, ?, ?)").run(id, title, "[]", now, now);
  return getDocument(id);
}
export function updateDocument(id: string, title: string, blocks: DocumentBlock[], version: number): WorkspaceDocument {
  const result = db().prepare("UPDATE documents SET title = ?, blocks = ?, version = version + 1, updatedAt = ? WHERE id = ? AND version = ?")
    .run(title, JSON.stringify(blocks), new Date().toISOString(), id, version);
  if (!result.changes) { getDocument(id); fail(409, "This document changed in another tab. Your edits are still here; copy them before reloading."); }
  return getDocument(id);
}
export function appendDocumentBlock(id: string, block: DocumentBlock, version: number): WorkspaceDocument {
  return transaction(() => {
    const document = getDocument(id);
    if (document.version !== version) fail(409, "This document changed. Refresh the document list and try again.");
    return updateDocument(id, document.title, [...document.blocks, block], version);
  });
}
