"use client";
import { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, Check, Ellipsis, Printer, Download, FileDown, FileChartColumn, RefreshCw, Save, Table2, Plus, Upload } from "lucide-react";
import { BarChart, Bar, LineChart, Line, PieChart, Pie, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from "recharts";
import type { Answer, DocumentBlock, Field, Form, Report, ResponseRecord, WorkspaceDocument } from "../lib/types";
import { reportTypes, type ReportType } from "../lib/types";
import { findReport, reportTypeShort } from "../lib/reports";
import { api } from "../lib/api";
import { AiIcon, chartColors as colors, Button, Modal, SelectBox, Tip, toast } from "./ui";
import { PdfStudio } from "./pdf-studio";
import { DocumentSidebar } from "./document-sidebar";
import { ImportCsvModal } from "./csv-import";
import { responseSampleCsv } from "../lib/csv";

function displayAnswer(field: Field, answer?: Answer) {
  if (["image", "images"].includes(field.type)) return answer ? `${Array.isArray(answer) ? answer.length : 1} image(s)` : "—";
  return Array.isArray(answer) ? answer.join(field.type === "date_range" ? " to " : ", ") : String(answer ?? "—");
}

export function ResponseTable({ form, onAction, refresh }: { form: Form; onAction: (work: () => Promise<void>) => void; refresh: () => void }) {
  const [rows, setRows] = useState<ResponseRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("submittedAt");
  const [asc, setAsc] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [columns, setColumns] = useState(false);
  const [detail, setDetail] = useState<ResponseRecord>();
  const [pdf, setPdf] = useState(false);
  const [error, setError] = useState("");
  const [loading,setLoading]=useState(true);
  const [revision, setRevision] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  useEffect(() => {
    let active = true; setLoading(true);
    const query = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), search, sort, direction: asc ? "asc" : "desc" });
    api<{ rows: ResponseRecord[]; total: number }>(`responses/${form.id}?${query}`)
      .then(data => { if (active) { if (page > 0 && page * pageSize >= data.total) { setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1)); return; } setRows(data.rows); setTotal(data.total); setError(""); } })
      .catch(e => active && setError(e.message)).finally(()=>active && setLoading(false));
    return () => { active = false; };
  }, [form.id, page, pageSize, search, sort, asc, revision]);
  const visible = form.fields.filter(f => !hidden.includes(f.id));
  const display = rows;
  function sortBy(id: string) { setAsc(sort === id ? !asc : true); setSort(id); setPage(0); }
  return <div className="stack response-view">
    <div className="section-head response-view-head"><div><span className="eyebrow">Response data</span><h2>Responses</h2><p className="muted">{total} recorded submissions</p></div>
      <div className="actions">
        <Button onClick={() => onAction(async () => { await api(`ai/samples/${form.id}`, "POST"); refresh(); setPage(0); setRevision(r => r + 1); toast("Sample responses generated."); })}><Plus size={15} /> Generate samples</Button>
        <Button onClick={() => setImportOpen(true)}><Upload size={15} /> Import CSV</Button>
        <a className="btn btn-secondary" href={`/api/responses/${form.id}/csv`}><Download size={15} /> Export CSV</a>
      </div></div>
    <div className="panel response-panel">
      <div className="section-head response-toolbar">
        <input className="search" aria-label="Search responses" placeholder="Search responses…" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
        <p className="response-scroll-hint">Scroll inside table <span aria-hidden="true">↕ ↔</span></p>
        <div className="relative"><Button onClick={() => setColumns(!columns)}><Table2 size={15} /> Columns</Button>
          {columns && <div className="column-menu">{form.fields.map(f => <label className="check" key={f.id}><input type="checkbox" checked={!hidden.includes(f.id)} onChange={() => setHidden(old => old.includes(f.id) ? old.filter(id => id !== f.id) : [...old, f.id])} />{f.label}</label>)}</div>}</div>
      </div>
      {error && <p className="error response-panel-msg" role="alert">{error} <button onClick={()=>setRevision(r=>r+1)}>Retry</button></p>}
      <div className="table-wrap response-table-wrap" role="region" aria-label="Responses table" tabIndex={0}>
        <table className="response-table"><thead><tr><th scope="col" aria-sort={sort === "submittedAt" ? (asc ? "ascending" : "descending") : "none"}><button onClick={() => sortBy("submittedAt")}>Submitted {sort === "submittedAt" && (asc ? <ArrowUp /> : <ArrowDown />)}</button></th>
          {visible.map(f => <th scope="col" aria-sort={sort === f.id ? (asc ? "ascending" : "descending") : "none"} key={f.id}><button onClick={() => sortBy(f.id)}>{f.label} {sort === f.id && (asc ? <ArrowUp /> : <ArrowDown />)}</button></th>)}<th scope="col">Details</th></tr></thead>
          <tbody>{display.map(r => <tr key={r.id}><td>{new Date(r.submittedAt).toLocaleDateString()}</td>
            {visible.map(f => <td key={f.id}><span className="response-value" title={displayAnswer(f, r.answers[f.id])}>{displayAnswer(f, r.answers[f.id])}</span></td>)}
            <td><button className="link" onClick={() => setDetail(r)}>View</button></td></tr>)}</tbody></table>
        {loading ? <p className="response-panel-msg" role="status">Loading responses…</p> : !error && !display.length ? <p className="response-panel-msg">{search?"No matching responses.":"Share your form to collect the first response."}</p> : null}
      </div>
      <div className="response-pagination"><span className="muted" aria-live="polite">{total ? `Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${total} responses` : "No responses"}</span><div className="actions">
        <label className="page-size">Rows per page <SelectBox label="Rows per page" value={String(pageSize)} onChange={value => { setPageSize(Number(value)); setPage(0); }} options={[{ value: "10", label: "10" }, { value: "25", label: "25" }, { value: "50", label: "50" }]} /></label>
        <span className="page-indicator">Page {page + 1} of {Math.max(1, Math.ceil(total / pageSize))}</span>
        <Button disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</Button><Button disabled={(page + 1) * pageSize >= total} onClick={() => setPage(p => p + 1)}>Next</Button></div></div>
    </div>
    {detail && <Modal title="Response details" onClose={() => setDetail(undefined)}>
      <div className="stack-sm response-detail">{(detail.fields || form.fields).map(f => <div key={f.id}><span className="field-label">{f.label}</span>{["image", "images"].includes(f.type) && detail.answers[f.id] ? <div className="image-thumbnails">{(Array.isArray(detail.answers[f.id]) ? detail.answers[f.id] as string[] : [String(detail.answers[f.id])]).map((src, i) => <a href={src} download={`image-${i + 1}`} key={i}><img src={src} alt={`${f.label} ${i + 1}`} /></a>)}</div> : <p>{displayAnswer(f, detail.answers[f.id])}</p>}</div>)}
        <Button onClick={() => setPdf(true)}><FileDown size={15} /> Print / PDF</Button></div>
    </Modal>}
    {pdf && <PdfStudio form={form} response={detail} onClose={() => setPdf(false)} />}
    {importOpen && <ImportCsvModal
      title="Import responses"
      description="Use the sample headers, add your response rows, then upload the file."
      sampleName={`${form.title || "responses"}-sample.csv`}
      sampleCsv={responseSampleCsv(form)}
      busy={importBusy}
      onClose={() => { if (!importBusy) setImportOpen(false); }}
      onImport={async file => {
        setImportBusy(true);
        try {
          const csv = await file.text();
          await api(`responses/${form.id}/import`, "POST", { csv });
          setImportOpen(false);
          refresh();
          setPage(0);
          setRevision(r => r + 1);
          toast("Responses imported.");
        } catch (e) {
          toast((e as Error).message || "Import failed.", { type: "error" });
          throw e;
        } finally {
          setImportBusy(false);
        }
      }}
    />}
  </div>;
}


function reportDocumentBlocks(report: Report): DocumentBlock[] {
  const data = report.data;
  const blocks: DocumentBlock[] = [
    { id: crypto.randomUUID(), type: "text", title: data.reportTitle, text: [data.subtitle, data.executiveSummary].filter(Boolean).join("\n\n"), style: "heading" },
  ];
  for (const k of data.kpis) {
    blocks.push({ id: crypto.randomUUID(), type: "stat", title: k.label, text: "", stat: { value: k.value, context: k.context, delta: k.delta, sentiment: k.sentiment } });
  }
  for (const c of data.charts) {
    blocks.push({ id: crypto.randomUUID(), type: "chart", title: c.title, text: [c.subtitle, c.insight].filter(Boolean).join("\n\n"), chart: { type: c.type, labels: c.labels, values: c.values, metricLabel: c.metricLabel } });
  }
  for (const t of data.tables) {
    blocks.push({ id: crypto.randomUUID(), type: "table", title: t.title, text: t.description, headers: t.headers, rows: t.rows });
  }
  for (const f of data.keyFindings) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: f.title, text: [f.detail, f.evidence].filter(Boolean).join("\n\n") });
  }
  for (const r of data.recommendations) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: r.title, text: [r.priority, r.action, r.owner, r.expectedImpact].filter(Boolean).join("\n\n") });
  }
  return blocks.slice(0, 1000);
}

export function ReportView({
  reports,
  scopePrefix,
  count,
  generate,
  busy,
}: {
  reports: Record<string, Report>;
  scopePrefix: string;
  count: number;
  generate: (type: ReportType) => void;
  busy: boolean;
}) {
  const types = Object.keys(reportTypes) as ReportType[];
  const [selectedBlock, setSelectedBlock] = useState<DocumentBlock>();
  const [type, setType] = useState<ReportType>(
    () => types.find(t => findReport(reports, scopePrefix, t)) || "descriptive",
  );
  const [saving, setSaving] = useState(false);
  const report = findReport(reports, scopePrefix, type);
  const typeLabel = reportTypes[type];

  async function saveToDocuments() {
    if (!report) return;
    setSaving(true);
    try {
      const title = `${report.data.reportTitle} · ${typeLabel}`;
      const doc = await api<WorkspaceDocument>("documents", "POST", { title: title.slice(0, 200) });
      const blocks = reportDocumentBlocks(report);
      await api(`documents/${doc.id}`, "PUT", { title: doc.title, blocks, version: doc.version });
      toast("Report saved to Documents.");
    } catch (e) {
      toast((e as Error).message || "Could not save report.", { type: "error" });
    } finally {
      setSaving(false);
    }
  }

  function menu(block: Omit<DocumentBlock, "id">) {
    return <details className="report-section-menu no-print"><Tip label="Section actions"><summary aria-label={`Actions for ${block.title}`}><Ellipsis /></summary></Tip><div><button onClick={() => setSelectedBlock({ ...block, id: crypto.randomUUID() })}>Add to document</button></div></details>;
  }

  const toolbar = (
    <div className="report-toolbar no-print">
      <div className="report-toolbar-main">
        <div className="report-toolbar-copy">
          <span className="eyebrow"><AiIcon size={12} /> AI Report</span>
          <h2 className="report-toolbar-title">{typeLabel}</h2>
          <p className="muted">
            {report
              ? <>Saved preview · Generated {new Date(report.generatedAt).toLocaleDateString()} · {report.responseCount} responses analyzed</>
              : <>Reports use up to 60 recent responses. Choose a type, then generate and save.</>}
          </p>
        </div>
        <div className="report-action-buttons">
          {report && <>
            <Button onClick={() => window.print()} disabled={busy || saving}><Printer />Print</Button>
            <Button onClick={() => void saveToDocuments()} disabled={busy || saving}><Save />{saving ? "Saving…" : "Save"}</Button>
            <Button variant="primary" disabled={!count || busy} onClick={() => generate(type)}>
              <RefreshCw className={busy ? "spin" : undefined} />{busy ? "Re-running…" : "Re-run report"}
            </Button>
          </>}
          {!report && (
            <Button variant="primary" disabled={!count || busy} onClick={() => generate(type)}>
              <FileChartColumn />{busy ? "Generating…" : "Generate & save"}
            </Button>
          )}
        </div>
      </div>
      <div className="report-type-tabs" role="tablist" aria-label="Report type">
        {types.map(t => {
          const saved = Boolean(findReport(reports, scopePrefix, t));
          const active = type === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? "active" : ""}
              disabled={busy}
              onClick={() => setType(t)}
            >
              <span>{reportTypeShort[t]}</span>
              {saved && <Check className="report-type-saved" aria-label="Saved" />}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!report) {
    return (
      <div className="stack report-view">
        {toolbar}
        <div className="panel empty report-empty">
          <FileChartColumn className="report-icon" />
          <h2>No {reportTypeShort[type].toLowerCase()} report yet</h2>
          <p className="muted">
            {count
              ? `Generate a ${typeLabel.toLowerCase()} from ${count} recorded responses. It saves automatically so you can switch types and preview later.`
              : "Collect responses before generating a report."}
          </p>
          <Button variant="primary" disabled={!count || busy} onClick={() => generate(type)}>
            <FileChartColumn />{busy ? "Generating…" : "Generate & save"}
          </Button>
        </div>
      </div>
    );
  }

  const data = report.data;
  return (
    <div className="stack report-view">
      {toolbar}
      <div className="panel report-section report-hero">
        {menu({ type: "text", title: data.reportTitle, text: [data.subtitle, data.executiveSummary].filter(Boolean).join("\n\n") })}
        <div className="report-hero-meta">
          <span className="badge badge-report">{typeLabel}</span>
          <span className="badge badge-saved">Saved</span>
        </div>
        <h2>{data.reportTitle}</h2>
        <p className="muted">{data.subtitle}</p>
        <p className="summary">{data.executiveSummary}</p>
      </div>
      <div className="kpi-grid">{data.kpis.map((k, i) => <div className="panel report-section" key={i}>{menu({ type: "stat", title: k.label, text: "", stat: { value: k.value, context: k.context, delta: k.delta, sentiment: k.sentiment } })}<span className="field-label">{k.label}</span><h2>{k.value}</h2><p className="muted">{k.context}</p></div>)}</div>
      <div className="cards-grid">{data.charts.map((c, i) => {
        const points = c.labels.map((label, j) => ({ label, value: c.values[j] || 0 }));
        return <div className="panel report-section" key={i}>{menu({ type: "chart", title: c.title, text: [c.subtitle, c.insight].filter(Boolean).join("\n\n"), chart: { type: c.type, labels: c.labels, values: c.values, metricLabel: c.metricLabel } })}<h3>{c.title}</h3><p className="muted">{c.subtitle}</p>
          <div className="chart"><ResponsiveContainer width="100%" height="100%">
            {c.type.toLowerCase() === "doughnut" || c.type.toLowerCase() === "pie"
              ? <PieChart><Pie data={points} dataKey="value" nameKey="label" innerRadius={45} outerRadius={85}>{points.map((_, j) => <Cell key={j} fill={colors[j % colors.length]} />)}</Pie><Tooltip /></PieChart>
              : c.type.toLowerCase() === "line" ? <LineChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Line dataKey="value" stroke={colors[0]} /></LineChart>
              : <BarChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Bar dataKey="value" fill={colors[0]} /></BarChart>}
          </ResponsiveContainer></div><p className="muted">{c.insight}</p></div>;
      })}</div>
      {data.tables.map((t, i) => <div className="panel report-section" key={i}>{menu({ type: "table", title: t.title, text: t.description, headers: t.headers, rows: t.rows })}<h3>{t.title}</h3><p className="muted">{t.description}</p><div className="table-wrap"><table><thead><tr>{t.headers.map((h,j) => <th key={j}>{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r,j) => <tr key={j}>{r.map((v,k) => <td key={k}>{v}</td>)}</tr>)}</tbody></table></div></div>)}
      <div className="panel stack-sm"><h3>Key findings</h3>{data.keyFindings.map((f,i) => <div className="report-section report-item" key={i}>{menu({ type: "text", title: f.title, text: [f.detail, f.evidence, f.sentiment].filter(Boolean).join("\n\n") })}<strong>{f.title}</strong><p>{f.detail}</p><p className="muted">{f.evidence}</p></div>)}</div>
      <div className="panel stack-sm"><h3>Recommendations</h3>{data.recommendations.map((r,i) => <div className="report-section report-item" key={i}>{menu({ type: "text", title: r.title, text: [r.priority, r.action, r.owner, r.expectedImpact].filter(Boolean).join("\n\n") })}<span className="badge">{r.priority}</span> <strong>{r.title}</strong><p>{r.action}</p><p className="muted">{r.owner} · {r.expectedImpact}</p></div>)}</div>
      {selectedBlock && <DocumentSidebar key={selectedBlock.id} block={selectedBlock} close={() => setSelectedBlock(undefined)} />}
    </div>
  );
}
