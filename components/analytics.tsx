"use client";
import { useEffect, useState } from "react";
import { Download, FileDown, Sparkles, Table2, WandSparkles } from "lucide-react";
import { BarChart, Bar, LineChart, Line, PieChart, Pie, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from "recharts";
import type { Answer, Field, Form, Report, ResponseRecord } from "../lib/types";
import { api } from "../lib/api";
import { Button, Modal } from "./ui";
import { PdfStudio } from "./pdf-studio";

function displayAnswer(field: Field, answer?: Answer) {
  if (["image", "images"].includes(field.type)) return answer ? `${Array.isArray(answer) ? answer.length : 1} image(s)` : "—";
  return Array.isArray(answer) ? answer.join(field.type === "date_range" ? " to " : ", ") : String(answer ?? "—");
}

export function ResponseTable({ form, onAction, refresh }: { form: Form; onAction: (work: () => Promise<void>) => void; refresh: () => void }) {
  const [rows, setRows] = useState<ResponseRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("submittedAt");
  const [asc, setAsc] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [columns, setColumns] = useState(false);
  const [detail, setDetail] = useState<ResponseRecord>();
  const [pdf, setPdf] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ limit: "50", offset: String(page * 50), search, sort, direction: asc ? "asc" : "desc" });
    api<{ rows: ResponseRecord[]; total: number }>(`responses/${form.id}?${query}`)
      .then(data => { if (active) { setRows(data.rows); setTotal(data.total); setError(""); } })
      .catch(e => active && setError(e.message));
    return () => { active = false; };
  }, [form.id, page, search, sort, asc, revision]);
  const visible = form.fields.filter(f => !hidden.includes(f.id));
  const display = rows;
  function sortBy(id: string) { setAsc(sort === id ? !asc : true); setSort(id); setPage(0); }
  return <div className="stack">
    <div className="section-head"><div><span className="eyebrow">Response data</span><h2>Responses</h2><p className="muted">{total} recorded submissions</p></div>
      <div className="actions">
        <Button onClick={() => onAction(async () => { await api(`ai/samples/${form.id}`, "POST"); refresh(); setPage(0); setRevision(r => r + 1); })}><WandSparkles size={15} /> Generate samples</Button>
        <a className="btn btn-secondary" href={`/api/responses/${form.id}/csv`}><Download size={15} /> Export CSV</a>
      </div></div>
    <div className="panel stack-sm"><div className="section-head"><input className="search" placeholder="Search responses…" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
      <div className="relative"><Button onClick={() => setColumns(!columns)}><Table2 size={15} /> Columns</Button>
        {columns && <div className="column-menu">{form.fields.map(f => <label className="check" key={f.id}><input type="checkbox" checked={!hidden.includes(f.id)} onChange={() => setHidden(old => old.includes(f.id) ? old.filter(id => id !== f.id) : [...old, f.id])} />{f.label}</label>)}</div>}</div></div>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap"><table><thead><tr><th><button onClick={() => sortBy("submittedAt")}>Submitted {sort === "submittedAt" && (asc ? "↑" : "↓")}</button></th>
        {visible.map(f => <th key={f.id}><button onClick={() => sortBy(f.id)}>{f.label} {sort === f.id && (asc ? "↑" : "↓")}</button></th>)}<th>Details</th></tr></thead>
        <tbody>{display.map(r => <tr key={r.id}><td>{new Date(r.submittedAt).toLocaleDateString()}</td>
          {visible.map(f => <td key={f.id}>{displayAnswer(f, r.answers[f.id])}</td>)}
          <td><button className="link" onClick={() => setDetail(r)}>View</button></td></tr>)}</tbody></table></div>
      {!display.length && <p className="muted">No responses to display.</p>}
      <div className="section-head"><span className="muted">Page {page + 1} of {Math.max(1, Math.ceil(total / 50))}</span><div className="actions">
        <Button disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</Button><Button disabled={(page + 1) * 50 >= total} onClick={() => setPage(p => p + 1)}>Next</Button></div></div>
    </div>
    {detail && <Modal title="Response details" onClose={() => setDetail(undefined)}>
      <div className="stack-sm">{(detail.fields || form.fields).map(f => <div key={f.id}><span className="field-label">{f.label}</span>{["image", "images"].includes(f.type) && detail.answers[f.id] ? <div className="image-thumbnails">{(Array.isArray(detail.answers[f.id]) ? detail.answers[f.id] as string[] : [String(detail.answers[f.id])]).map((src, i) => <a href={src} download={`image-${i + 1}`} key={i}><img src={src} alt={`${f.label} ${i + 1}`} /></a>)}</div> : <p>{displayAnswer(f, detail.answers[f.id])}</p>}</div>)}
        <Button onClick={() => setPdf(true)}><FileDown size={15} /> Print / PDF</Button></div>
    </Modal>}
    {pdf && <PdfStudio form={form} response={detail} onClose={() => setPdf(false)} />}
  </div>;
}

const colors = ["#0284c7", "#10b981", "#6366f1", "#f59e0b", "#ef4444"];
export function ReportView({ report, count, generate, busy }: { report?: Report; count: number; generate: () => void; busy: boolean }) {
  if (!report) return <div className="panel empty"><div className="empty-icon"><Sparkles size={26} /></div><h2>Executive AI Report</h2>
    <p className="muted">Generate an executive brief from {count} recorded responses.</p>
    <Button variant="primary" disabled={!count || busy} onClick={generate}><Sparkles size={16} /> {busy ? "Generating…" : "Generate AI Report"}</Button></div>;
  const data = report.data;
  return <div className="stack"><div className="section-head no-print"><span className="muted">Generated {new Date(report.generatedAt).toLocaleDateString()}</span>
    <div className="actions"><Button onClick={() => window.print()}>Print report</Button><Button variant="primary" disabled={busy} onClick={generate}><Sparkles size={15} /> {busy ? "Generating…" : "Regenerate"}</Button></div></div>
    <div className="panel"><span className="eyebrow">Executive analytics</span><h2>{data.reportTitle}</h2><p className="muted">{data.subtitle}</p><p className="summary">{data.executiveSummary}</p></div>
    <div className="kpi-grid">{data.kpis.map((k, i) => <div className="panel" key={i}><span className="field-label">{k.label}</span><h2>{k.value}</h2><span className="badge">{k.delta}</span><p className="muted">{k.context}</p></div>)}</div>
    <div className="cards-grid">{data.charts.map((c, i) => {
      const points = c.labels.map((label, j) => ({ label, value: c.values[j] || 0 }));
      return <div className="panel" key={i}><h3>{c.title}</h3><p className="muted">{c.subtitle}</p>
        <div className="chart"><ResponsiveContainer width="100%" height="100%">
          {c.type.toLowerCase() === "doughnut" || c.type.toLowerCase() === "pie"
            ? <PieChart><Pie data={points} dataKey="value" nameKey="label" innerRadius={45} outerRadius={85}>{points.map((_, j) => <Cell key={j} fill={colors[j % colors.length]} />)}</Pie><Tooltip /></PieChart>
            : c.type.toLowerCase() === "line" ? <LineChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Line dataKey="value" stroke="#0284c7" /></LineChart>
            : <BarChart data={points}><XAxis dataKey="label" /><YAxis /><Tooltip /><Bar dataKey="value" fill="#0284c7" /></BarChart>}
        </ResponsiveContainer></div><p className="muted">{c.insight}</p></div>;
    })}</div>
    {data.tables.map((t, i) => <div className="panel" key={i}><h3>{t.title}</h3><p className="muted">{t.description}</p><div className="table-wrap"><table><thead><tr>{t.headers.map((h,j) => <th key={j}>{h}</th>)}</tr></thead>
      <tbody>{t.rows.map((r,j) => <tr key={j}>{r.map((v,k) => <td key={k}>{v}</td>)}</tr>)}</tbody></table></div></div>)}
    <div className="panel stack-sm"><h3>Key findings</h3>{data.keyFindings.map((f,i) => <div key={i}><strong>{f.title}</strong><p>{f.detail}</p><p className="muted">{f.evidence}</p></div>)}</div>
    <div className="panel stack-sm"><h3>Recommendations</h3>{data.recommendations.map((r,i) => <div key={i}><span className="badge">{r.priority}</span> <strong>{r.title}</strong><p>{r.action}</p><p className="muted">{r.owner} · {r.expectedImpact}</p></div>)}</div>
  </div>;
}
