"use client";
import { useEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { ArrowLeft, ArrowUp, ArrowDown, FileText, GripVertical, Plus, Trash2 } from "lucide-react";
import { BarChart, Bar, LineChart, Line, PieChart, Pie, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from "recharts";
import type { DocumentBlock, WorkspaceDocument } from "../lib/types";
import { api } from "../lib/api";
import { Button } from "./ui";

const colors = ["#0284c7", "#10b981", "#6366f1", "#f59e0b", "#ef4444"];
function InlineText({ value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "0px"; el.style.height = `${el.scrollHeight}px`; } }, [value]);
  return <textarea {...props} ref={ref} value={value} rows={1} />;
}
function Chart({ block }: { block: DocumentBlock }) {
  const chart = block.chart;
  if (!chart) return null;
  const points = chart.labels.map((label, i) => ({ label, value: chart.values[i] ?? 0 }));
  const type = chart.type.toLowerCase();
  return <div className="chart document-chart" aria-label={`${block.title} chart`}><ResponsiveContainer width="100%" height="100%">
    {type === "doughnut" || type === "pie" ? <PieChart><Pie data={points} dataKey="value" nameKey="label" innerRadius={45} outerRadius={85}>{points.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}</Pie><Tooltip /></PieChart>
      : type === "line" ? <LineChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Line dataKey="value" stroke="#0284c7" /></LineChart>
      : <BarChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Bar dataKey="value" fill="#0284c7" /></BarChart>}
  </ResponsiveContainer></div>;
}
export function DocumentEditor({ id }: { id: string }) {
  const [doc, setDoc] = useState<WorkspaceDocument>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { let active = true; api<WorkspaceDocument>(`documents/${id}`).then(value => { if (active) setDoc(value); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, [id]);
  useEffect(() => { function beforeUnload(e: BeforeUnloadEvent) { if (dirty) e.preventDefault(); } window.addEventListener("beforeunload", beforeUnload); return () => window.removeEventListener("beforeunload", beforeUnload); }, [dirty]);
  function update(change: (value: WorkspaceDocument) => WorkspaceDocument) { setDoc(old => old ? change(old) : old); setDirty(true); setNotice(""); }
  function changeBlock(index: number, patch: Partial<DocumentBlock>) { update(old => ({ ...old, blocks: old.blocks.map((block, i) => i === index ? { ...block, ...patch } : block) })); }
  function move(index: number, direction: number) { update(old => { const blocks = [...old.blocks], destination = index + direction; if (destination < 0 || destination >= blocks.length) return old; [blocks[index], blocks[destination]] = [blocks[destination], blocks[index]]; return { ...old, blocks }; }); }
  function insert(style: "paragraph" | "heading" | "bullet", index: number) { update(old => { const blocks = [...old.blocks]; blocks.splice(index, 0, { id: crypto.randomUUID(), type: "text", style, title: "", text: "" }); return { ...old, blocks }; }); }
  async function save() {
    if (!doc || busy) return;
    setBusy(true); setError(""); setNotice("");
    try { const saved = await api<WorkspaceDocument>(`documents/${id}`, "PUT", { title: doc.title, blocks: doc.blocks, version: doc.version }); setDoc(saved); setDirty(false); setNotice("All changes saved"); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save document."); }
    finally { setBusy(false); }
  }
  if (!doc) return <main className="document-editor"><a href="/">← Workspace</a><p role={error ? "alert" : undefined}>{error || "Loading document…"}</p>{error && <p><a href="/">Return to the workspace to sign in or try again.</a></p>}</main>;
  return <main className="doc-canvas"><header className="doc-topbar"><div className="doc-breadcrumb"><a href="/" aria-label="Back to workspace"><ArrowLeft size={16} /></a><span>Workspace</span><span className="doc-divider">/</span><FileText size={15} /><span className="doc-current">{doc.title || "Untitled"}</span></div><div className="doc-save"><span aria-live="polite">{busy ? "Saving…" : dirty ? "Unsaved changes" : notice || "Saved"}</span><Button variant="primary" onClick={() => void save()} disabled={busy || !dirty || !doc.title.trim()}>Save</Button></div></header>
    <div className="doc-page">{error && <p className="error" role="alert">{error}</p>}
      <div className="doc-page-icon"><FileText size={25} strokeWidth={1.6} /></div><div className="doc-kicker">WORKSPACE DOCUMENT</div>
      <fieldset className="doc-content" disabled={busy}><input aria-label="Document title" className="doc-title" maxLength={200} placeholder="Untitled" value={doc.title} onChange={e => update(old => ({ ...old, title: e.target.value }))} />
        <div className="doc-meta">Your report, together in one place <span>·</span> {doc.blocks.length} {doc.blocks.length === 1 ? "block" : "blocks"}</div>
        <div className="doc-rule" />
        {!doc.blocks.length && <p className="doc-empty">Start writing below, or add a section from a report.</p>}
        {doc.blocks.map((block, index) => <section className={`canvas-block canvas-block-${block.type}`} key={block.id}>
          <div className="block-controls"><details><summary aria-label={`Options for ${block.title || "text block"}`} title="Block options"><GripVertical size={16} /></summary><div className="block-menu"><button type="button" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /> Move up</button><button type="button" disabled={index === doc.blocks.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /> Move down</button><button type="button" onClick={() => update(old => ({ ...old, blocks: old.blocks.filter((_, i) => i !== index) }))}><Trash2 size={14} /> Delete</button></div></details></div>
          {block.type === "stat" && block.stat ? <div className="canvas-stat"><div className="stat-caption">STATISTIC</div><InlineText className="canvas-stat-label" aria-label="Statistic label" value={block.title} placeholder="Statistic" onChange={e => changeBlock(index, { title: e.target.value })} /><InlineText className="canvas-stat-value" aria-label="Statistic value" value={block.stat.value} onChange={e => changeBlock(index, { stat: { ...block.stat!, value: e.target.value } })} /><InlineText className="canvas-stat-context" aria-label="Statistic context" value={block.stat.context} placeholder="Add context…" onChange={e => changeBlock(index, { stat: { ...block.stat!, context: e.target.value } })} />{(block.stat.delta || block.stat.sentiment) && <div className="stat-extra">{[block.stat.delta, block.stat.sentiment].filter(Boolean).join(" · ")}</div>}</div> : <>
            {(block.title || !block.style) && <InlineText className="canvas-heading" aria-label="Section title" value={block.title} placeholder="Section title" onChange={e => changeBlock(index, { title: e.target.value })} />}
            {block.type === "chart" && <Chart block={block} />}
            {block.type === "table" && <div className="table-wrap canvas-table"><table><thead><tr>{block.headers?.map((header, j) => <th key={j}><input aria-label={`Column ${j + 1} heading`} value={header} onChange={e => changeBlock(index, { headers: block.headers!.map((h, k) => k === j ? e.target.value : h) })} /></th>)}</tr></thead><tbody>{block.rows?.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}><input aria-label={`Row ${j + 1}, column ${k + 1}`} value={cell} onChange={e => changeBlock(index, { rows: block.rows!.map((r, ri) => ri === j ? r.map((v, ci) => ci === k ? e.target.value : v) : r) })} /></td>)}</tr>)}</tbody></table></div>}
            <div className={`canvas-copy canvas-copy-${block.style || "paragraph"}`}>{block.style === "bullet" && <span aria-hidden="true">•</span>}<InlineText aria-label={block.style === "heading" ? "Heading" : "Text"} value={block.text} placeholder={block.style === "heading" ? "Heading" : block.style === "bullet" ? "List item" : "Write something…"} onChange={e => changeBlock(index, { text: e.target.value })} /></div>
          </>}
        </section>)}
        <div className="doc-insert"><Plus size={16} /><span>Add a block</span><button type="button" onClick={() => insert("paragraph", doc.blocks.length)}>Text</button><button type="button" onClick={() => insert("heading", doc.blocks.length)}>Heading</button><button type="button" onClick={() => insert("bullet", doc.blocks.length)}>Bullet</button></div>
      </fieldset>
    </div>
  </main>;
}
