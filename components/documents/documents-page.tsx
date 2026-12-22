"use client";
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, Plus, Search } from "lucide-react";
import type { WorkspaceDocument } from "@/lib/types";
import { api } from "@/lib/api";
import { Button, toast } from "@/components/ui";

export function DocumentsPage() {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setDocuments(await api<WorkspaceDocument[]>("documents"));
  }

  useEffect(() => {
    refresh().catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(doc => doc.title.toLowerCase().includes(q));
  }, [documents, query]);

  async function create() {
    if (!title.trim()) return;
    setBusy(true); setError("");
    try {
      const doc = await api<WorkspaceDocument>("documents", "POST", { title: title.trim() });
      setTitle("");
      setDocuments(old => [doc, ...old]);
      toast(`Created “${doc.title}”.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not create document.";
      setError(message);
      toast(message, { type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <header className="topbar topbar-hub">
      <div className="section-head top-head">
        <div className="top-head-copy">
          <h1>Documents</h1>
          <p className="muted">Create and open workspace documents for reports and notes.</p>
        </div>
        <div className="page-create">
          <input
            id="new-document-title"
            value={title}
            maxLength={200}
            placeholder="New document title"
            aria-label="New document title"
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") void create(); }}
          />
          <Button variant="primary" disabled={busy || !title.trim()} onClick={() => void create()}>
            <Plus size={16} /> Create
          </Button>
        </div>
      </div>
    </header>
    <main className="content"><div className="content-inner stack page-stack">
      {!!documents.length && (
        <div className="section-head">
          <label className="page-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search documents"
              placeholder="Search documents"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </label>
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {loading && <div role="status"><div className="loading-bar" aria-hidden><span /></div><p>Loading documents…</p></div>}

      {!loading && !documents.length && (
        <div className="panel empty">
          <div className="empty-icon"><FileText size={24} /></div>
          <h2>No documents yet</h2>
          <p className="muted">Create a document above to collect report sections and notes.</p>
        </div>
      )}

      {!loading && !!documents.length && !filtered.length && (
        <p>No matching documents. <button className="link" onClick={() => setQuery("")}>Clear search</button></p>
      )}

      {!!filtered.length && (
        <div className="cards-grid docs-grid">
          {filtered.map(doc => (
            <article className="panel resource-card doc-card" key={doc.id}>
              <div className="card-meta">
                <span className="badge badge-docs">{doc.blocks.length} {doc.blocks.length === 1 ? "block" : "blocks"}</span>
                <span className="badge badge-docs">Updated {new Date(doc.updatedAt).toLocaleDateString()}</span>
              </div>
              <div className="doc-card-row">
                <div className="doc-card-icon" aria-hidden="true"><FileText size={18} /></div>
                <div className="doc-card-body">
                  <h2 className="card-title">{doc.title}</h2>
                </div>
              </div>
              <div className="card-footer">
                <a className="btn btn-primary" href={`/documents/${doc.id}`}>
                  Open document <ExternalLink size={14} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div></main>
    </>
  );
}
