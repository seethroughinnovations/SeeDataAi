"use client";
import { useEffect, useState } from "react";
import { ArrowUpDown, ArrowUp, ArrowDown, Download, FileDown, Plus, Table2, Upload } from "lucide-react";
import type { Form, ResponseRecord } from "@/lib/types";
import { api } from "@/lib/api";
import { displayAnswer } from "@/lib/reports/document-blocks";
import { Button, Modal, SelectBox, toast } from "@/components/ui";
import { PdfStudio } from "@/components/forms/pdf-studio";
import { ImportCsvModal } from "@/components/import/csv-import";
import { responseSampleCsv } from "@/lib/csv";

export function ResponseTable({ form, onAction, refresh }: { form: Form; onAction: (work: () => Promise<void>) => void; refresh: () => void }) {
  const [rows, setRows] = useState<ResponseRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [field, setField] = useState("");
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
    let active = true; setLoading(true); setError("");
    const query = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), search, field, sort, direction: asc ? "asc" : "desc" });
    api<{ rows: ResponseRecord[]; total: number }>(`responses/${form.id}?${query}`)
      .then(data => { if (active) { if (page > 0 && page * pageSize >= data.total) { setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1)); return; } setRows(data.rows); setTotal(data.total); setError(""); } })
      .catch(e => active && setError(e.message)).finally(()=>active && setLoading(false));
    return () => { active = false; };
  }, [form.id, page, pageSize, search, field, sort, asc, revision]);
  const visible = form.fields.filter(f => !hidden.includes(f.id));
  function sortBy(id: string) { setAsc(sort === id ? !asc : true); setSort(id); setPage(0); }
  return <div className="stack response-view">
    <div className="section-head response-view-head"><div><span className="eyebrow">Response data</span><h2>Responses</h2><p className="muted">{loading ? "Loading…" : error ? "Count unavailable" : `${total} ${search ? "matching " : ""}${total === 1 ? "response" : "responses"}` }</p></div>
      <div className="actions">
        <Button className="btn-copy" onClick={() => onAction(async () => { await api(`ai/samples/${form.id}`, "POST"); refresh(); setPage(0); setRevision(r => r + 1); toast("Sample responses generated."); })}><Plus size={15} /> Generate samples</Button>
        <Button className="btn-export" onClick={() => setImportOpen(true)}><Upload size={15} /> Import CSV</Button>
        <a className="btn btn-export" href={`/api/responses/${form.id}/csv`}><Download size={15} /> Export CSV</a>
      </div></div>
    <div className="panel response-panel">
      <div className="section-head response-toolbar">
        <input className="search" type="search" aria-label="Search responses" placeholder="Search responses…" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
        <div className="table-filter">
          <SelectBox label="Search in column" value={field} options={[
            { value: "", label: "All columns" },
            ...form.fields.map(f => ({ value: f.id, label: f.label })),
          ]} onChange={value => { setField(value); setPage(0); }} />
        </div>
        <div className="relative"><Button className="btn-copy" onClick={() => setColumns(!columns)}><Table2 size={15} /> Columns</Button>
          {columns && <div className="column-menu">{form.fields.map(f => <label className="check" key={f.id}><input type="checkbox" checked={!hidden.includes(f.id)} onChange={() => setHidden(old => old.includes(f.id) ? old.filter(id => id !== f.id) : [...old, f.id])} />{f.label}</label>)}</div>}</div>
      </div>
      {error && <p className="error response-panel-msg" role="alert">{error} <button onClick={()=>setRevision(r=>r+1)}>Retry</button></p>}
      <div className="table-wrap response-table-wrap" role="region" aria-label="Responses table" tabIndex={0}>
        <table className="response-table"><thead><tr><th scope="col" aria-sort={sort === "submittedAt" ? (asc ? "ascending" : "descending") : "none"}><button onClick={() => sortBy("submittedAt")}><span className="th-label">Submitted</span> {sort === "submittedAt" ? (asc ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown aria-hidden="true" />}</button></th>
          {visible.map(f => <th scope="col" aria-sort={sort === f.id ? (asc ? "ascending" : "descending") : "none"} key={f.id}><button onClick={() => sortBy(f.id)} title={f.label}><span className="th-label">{f.label}</span> {sort === f.id ? (asc ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown aria-hidden="true" />}</button></th>)}<th scope="col">Details</th></tr></thead>
          <tbody>{!loading && !error && rows.map(r => <tr key={r.id}><td>{new Date(r.submittedAt).toLocaleDateString()}</td>
            {visible.map(f => <td key={f.id}><span className="response-value" title={displayAnswer(f, r.answers[f.id])}>{displayAnswer(f, r.answers[f.id])}</span></td>)}
            <td><button className="link" onClick={() => setDetail(r)}>View</button></td></tr>)}</tbody></table>
        {loading ? <div className="table-placeholder" role="status">Loading responses…<div className="row-skeleton" aria-hidden="true" /></div>
          : !error && !rows.length && <div className="table-placeholder" role="status">
            {search ? <>No matching responses. <button className="link" onClick={() => { setSearch(""); setPage(0); }}>Clear search</button></>
              : <>Share your form to collect responses or import existing answers. <button className="link" onClick={() => setImportOpen(true)}>Import CSV</button></>}
          </div>}
      </div>
      <div className="response-pagination"><span className="muted" aria-live="polite">{loading || error ? null : total ? `Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${total} responses` : "No responses"}</span><div className="actions">
        <label className="page-size">Rows per page <SelectBox label="Rows per page" value={String(pageSize)} onChange={value => { setPageSize(Number(value)); setPage(0); }} options={[{ value: "10", label: "10" }, { value: "25", label: "25" }, { value: "50", label: "50" }]} /></label>
        <span className="page-indicator">Page {page + 1} of {Math.max(1, Math.ceil(total / pageSize))}</span>
        <Button disabled={loading || !page} onClick={() => setPage(p => p - 1)}>Previous</Button><Button disabled={loading || (page + 1) * pageSize >= total} onClick={() => setPage(p => p + 1)}>Next</Button></div></div>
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
