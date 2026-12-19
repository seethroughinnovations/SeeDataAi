"use client";
import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Form, LinkActivityEvent, LinkActivityPage } from "@/lib/types";
import { Button, Modal, SelectBox } from "@/components/ui";
import { formatWhen } from "./format";

const eventTypeOptions = [
  { value: "all", label: "All events" },
  { value: "view", label: "Views" },
  { value: "start", label: "Starts" },
  { value: "submit", label: "Submits" },
];

export function ActivityRows({ rows }: { rows: LinkActivityEvent[] }) {
  if (!rows.length) return <tr><td colSpan={6} className="muted">No activity found.</td></tr>;
  return <>
    {rows.map(row => (
      <tr key={row.id}>
        <td>{formatWhen(row.at)}</td>
        <td><span className={`badge link-event-${row.type}`}>{row.type}</span></td>
        <td>{row.formTitle}</td>
        <td>{row.referrer}</td>
        <td>{row.source}</td>
        <td>{row.device}</td>
      </tr>
    ))}
  </>;
}

export function ActivityExplorer({
  surveyId,
  forms,
  onClose,
}: {
  surveyId: string;
  forms: Form[];
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [formId, setFormId] = useState("all");
  const [type, setType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<LinkActivityPage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(0); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      if (query) params.set("search", query);
      if (formId !== "all") params.set("formId", formId);
      if (type !== "all") params.set("type", type);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      setData(await api<LinkActivityPage>(`analytics/${encodeURIComponent(surveyId)}/activity?${params}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [surveyId, page, pageSize, query, formId, type, from, to]);

  useEffect(() => { void load(); }, [load]);

  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Modal title="All link activity" onClose={onClose} wide>
      <div className="stack link-activity-explorer">
        <div className="link-activity-filters">
          <label className="page-search link-activity-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search form, event, referrer, device…"
              aria-label="Search activity"
            />
          </label>
          <label className="field-label">
            Form
            <SelectBox
              label="Form"
              value={formId}
              onChange={value => { setFormId(value); setPage(0); }}
              options={[{ value: "all", label: "All forms" }, ...forms.map(f => ({ value: f.id, label: f.title }))]}
            />
          </label>
          <label className="field-label">
            Event
            <SelectBox label="Event" value={type} onChange={value => { setType(value); setPage(0); }} options={eventTypeOptions} />
          </label>
          <label className="field-label">
            From
            <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(0); }} />
          </label>
          <label className="field-label">
            To
            <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(0); }} />
          </label>
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="table-wrap">
          <table className="link-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Event</th>
                <th>Form</th>
                <th>Referrer</th>
                <th>Source</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? <tr><td colSpan={6} className="muted">Loading activity…</td></tr> : <ActivityRows rows={data?.rows || []} />}
            </tbody>
          </table>
        </div>
        <div className="section-head link-activity-pager">
          <p className="muted">{total} {total === 1 ? "event" : "events"}{loading ? " · refreshing…" : ""}</p>
          <div className="actions">
            <label className="page-size">Rows <SelectBox label="Rows per page" value={String(pageSize)} onChange={value => { setPageSize(Number(value)); setPage(0); }} options={[{ value: "10", label: "10" }, { value: "25", label: "25" }, { value: "50", label: "50" }]} /></label>
            <Button disabled={page <= 0 || loading} onClick={() => setPage(p => Math.max(0, p - 1))}>Previous</Button>
            <span className="muted">Page {Math.min(page + 1, pages)} of {pages}</span>
            <Button disabled={page + 1 >= pages || loading} onClick={() => setPage(p => p + 1)}>Next</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
