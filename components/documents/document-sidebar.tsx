"use client";
import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ExternalLink, Plus, X } from "lucide-react";
import type { DocumentBlock, WorkspaceDocument } from "@/lib/types";
import { api } from "@/lib/api";
import { Button, Tip, toast } from "@/components/ui";

export function DocumentSidebar({ block, close }: { block?: DocumentBlock; close: () => void }) {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<WorkspaceDocument>();
  async function refresh() { setDocuments(await api<WorkspaceDocument[]>("documents")); }
  useEffect(() => { refresh().catch(e => setError(e.message)).finally(() => setLoading(false)); }, []);
  async function add(doc: WorkspaceDocument) {
    if (!block) return;
    setBusy(true); setError("");
    try {
      const result = await api<WorkspaceDocument>(`documents/${doc.id}/blocks`, "POST", { block: { ...block, id: crypto.randomUUID() }, version: doc.version });
      setAdded(result); await refresh(); toast(`Added to ${result.title}.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not add section.";
      setError(message); toast(message, { type: "error" });
      try { await refresh(); } catch {}
    }
    finally { setBusy(false); }
  }
  async function create() {
    if (!title.trim()) return;
    setBusy(true); setError("");
    try {
      const doc = await api<WorkspaceDocument>("documents", "POST", { title: title.trim() });
      setTitle(""); setDocuments(old => [doc, ...old]);
      if (block) await add(doc);
      else { setAdded(doc); toast(`Created ${doc.title}.`); }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not create document.";
      setError(message); toast(message, { type: "error" });
    }
    finally { setBusy(false); }
  }
  return <Dialog.Root open onOpenChange={open => !open && close()}><Dialog.Portal>
    <Dialog.Overlay className="document-overlay" /><Dialog.Content onOpenAutoFocus={event => {
      event.preventDefault();
      document.getElementById("new-document-title")?.focus();
    }} className="document-sidebar" aria-describedby="document-sidebar-description">
      <div className="document-sidebar-head"><div><Dialog.Title>{block ? "Add to document" : "Documents"}</Dialog.Title><Dialog.Description id="document-sidebar-description">{block ? `Choose where to add “${block.title}”.` : "Create and open your workspace documents."}</Dialog.Description></div><Tip label="Close"><Dialog.Close className="icon-btn" aria-label="Close document sidebar"><X size={18} /></Dialog.Close></Tip></div>
      <div className="document-sidebar-body"><div className="document-create"><label className="field-label" htmlFor="new-document-title">Create a document</label><input id="new-document-title" value={title} maxLength={200} placeholder="Document title" onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void create(); }} /><Button variant="primary" disabled={busy || !title.trim()} onClick={() => void create()}><Plus />{block ? "Create and add" : "Create document"}</Button></div>
        {error && <p className="error" role="alert">{error}</p>}{added && <div className="document-success" role="status">{block ? `Added to ${added.title}.` : `Created ${added.title}.`} <a href={`/documents/${added.id}`} target="_blank" rel="noreferrer">Edit document <ExternalLink /></a></div>}
        <h3>Workspace documents</h3>{loading && <p role="status">Loading documents…</p>}{!loading && !error && !documents.length && <p className="muted">No documents yet. Create one above.</p>}
        <div className="document-list">{documents.map(doc => <div className="document-list-item" key={doc.id}><div><strong>{doc.title}</strong><span>{doc.blocks.length} {doc.blocks.length === 1 ? "block" : "blocks"} · Updated {new Date(doc.updatedAt).toLocaleDateString()}</span></div><div className="actions">{block && <Button className="btn-edit" disabled={busy} onClick={() => void add(doc)}>Add</Button>}<a className="link" href={`/documents/${doc.id}`} target="_blank" rel="noreferrer">Edit <ExternalLink /></a></div></div>)}</div>
      </div>
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
