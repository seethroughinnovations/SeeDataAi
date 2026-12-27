"use client";
import { TablePagination } from "./table-pagination";
import { useEffect, useState } from "react";
import { ArrowUpDown, ArrowUp, ArrowDown, Download, Search, Columns3, Upload } from "lucide-react";
import type { DataRow, DataSource } from "@/lib/types";
import { api } from "@/lib/api";
import { displayAnswer } from "@/lib/reports/document-blocks";
import { Button, Modal, SelectBox, toast } from "@/components/ui";
import { ImportCsvModal } from "@/components/import/csv-import";
import { dataSourceSampleCsv } from "@/lib/csv";

export function DataSourceTable({ source, refresh }: { source: DataSource; refresh: () => void }) {
  const [rows, setRows] = useState<DataRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [field, setField] = useState("");
  const [sort, setSort] = useState("submittedAt");
  const [asc, setAsc] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [columns, setColumns] = useState(false);
  const [detail, setDetail] = useState<DataRow>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  useEffect(() => {
    let active = true; setLoading(true); setError("");
    const query = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), search, field, sort, direction: asc ? "asc" : "desc" });
    api<{ rows: DataRow[]; total: number }>(`data-sources/${source.id}/rows?${query}`)
      .then(data => { if (active) { if (page > 0 && page * pageSize >= data.total) { setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1)); return; } setRows(data.rows); setTotal(data.total); setError(""); } })
      .catch(e => active && setError(e.message)).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [source.id, page, pageSize, search, field, sort, asc, revision]);
  const visible = source.fields.filter(f => !hidden.includes(f.id));
  function sortBy(id: string) { setAsc(sort === id ? !asc : true); setSort(id); setPage(0); }
  return <div className="stack response-view">
    <div className="panel response-panel source-panel">
      <div className="source-toolbar">
        <label className="page-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search rows" placeholder="Search rows" value={search}
            onChange={e => { setSearch(e.target.value); setPage(0); }} />
        </label>
        <div className="table-filter">
          <SelectBox label="Search in column" placeholder="All columns" value={field} options={[
            { value: "", label: "All columns" },
            ...source.fields.map(f => ({ value: f.id, label: f.label })),
          ]} onChange={value => { setField(value); setPage(0); }} />
        </div>
        <div className="relative">
          <Button aria-expanded={columns} onClick={() => setColumns(!columns)}><Columns3 /> Columns</Button>
          {columns && <div className="column-menu">
            {source.fields.map(f => <label className="check" key={f.id}>
              <input type="checkbox" checked={!hidden.includes(f.id)}
                onChange={() => setHidden(old => old.includes(f.id) ? old.filter(id => id !== f.id) : [...old, f.id])} />
              {f.label}
            </label>)}
          </div>}
        </div>
        <div className="source-transfers">
          <Button onClick={() => setImportOpen(true)}><Upload /> Import CSV</Button>
          <a className="btn btn-primary" href={`/api/data-sources/${source.id}/csv`}><Download /> Export CSV</a>
        </div>
      </div>
      {error && <p className="error response-panel-msg" role="alert">{error} <button onClick={() => setRevision(r => r + 1)}>Retry</button></p>}
      <div className="table-wrap response-table-wrap" role="region" aria-label="Data table" tabIndex={0}>
        <table className="response-table"><thead><tr><th scope="col" aria-sort={sort === "submittedAt" ? (asc ? "ascending" : "descending") : "none"}><button onClick={() => sortBy("submittedAt")}><span className="th-label">Imported</span> {sort === "submittedAt" ? (asc ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown aria-hidden="true" />}</button></th>
          {visible.map(f => <th scope="col" aria-sort={sort === f.id ? (asc ? "ascending" : "descending") : "none"} key={f.id}><button onClick={() => sortBy(f.id)} title={f.label}><span className="th-label">{f.label}</span> {sort === f.id ? (asc ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown aria-hidden="true" />}</button></th>)}<th scope="col">Details</th></tr></thead>
          <tbody>{!loading && !error && rows.map(r => <tr key={r.id}><td>{new Date(r.submittedAt).toLocaleDateString()}</td>
            {visible.map(f => <td key={f.id}><span className="response-value" title={displayAnswer(f, r.answers[f.id])}>{displayAnswer(f, r.answers[f.id])}</span></td>)}
            <td><button className="link" onClick={() => setDetail(r)}>View</button></td></tr>)}</tbody></table>
        {loading ? <div className="table-placeholder" role="status">Loading rows…<div className="row-skeleton" aria-hidden="true" /></div>
          : !error && !rows.length && <div className="table-placeholder" role="status">
            {search ? <>No matching rows. <button className="link" onClick={() => { setSearch(""); setPage(0); }}>Clear search</button></>
              : <>Use Import CSV to add your first rows.</>}
          </div>}
      </div>
      <TablePagination unit="rows" page={page} pageSize={pageSize} total={total}
        loading={loading} error={error} onPage={setPage} onPageSize={setPageSize} />
    </div>
    {detail && <Modal title="Row details" onClose={() => setDetail(undefined)}>
      <div className="stack-sm response-detail">{source.fields.map(f => <div key={f.id}><span className="field-label">{f.label}</span><p>{displayAnswer(f, detail.answers[f.id])}</p></div>)}</div>
    </Modal>}
    {importOpen && <ImportCsvModal
      title="Import rows"
      description="Use the sample headers, add your data rows, then upload the file."
      sampleName={`${source.title || "data"}-sample.csv`}
      sampleCsv={dataSourceSampleCsv(source.fields)}
      busy={importBusy}
      onClose={() => { if (!importBusy) setImportOpen(false); }}
      onImport={async file => {
        setImportBusy(true);
        try {
          const csv = await file.text();
          await api(`data-sources/${source.id}/import`, "POST", { csv });
          setImportOpen(false);
          refresh();
          setPage(0);
          setRevision(r => r + 1);
          toast("Rows imported.");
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
