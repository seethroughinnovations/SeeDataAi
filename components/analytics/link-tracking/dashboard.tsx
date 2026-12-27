"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { BarChart } from "@mui/x-charts/BarChart";
import { LineChart } from "@mui/x-charts/LineChart";
import { PieChart } from "@mui/x-charts/PieChart";
import { Activity, ArrowDown, ArrowUp, ArrowUpDown, Copy, ExternalLink, Eye, MousePointerClick, RefreshCw, Send, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Form, LinkTrackingDashboard } from "@/lib/types";
import { publicFormPath, publicFormUrl } from "@/lib/routing/routes";
import { Button, IconBtn, IconLink, SelectBox, toast } from "@/components/ui";
import { formatDay } from "./format";
import { Kpi } from "./kpi";
import { ActivityExplorer, ActivityRows } from "./activity-explorer";

// Keep each traffic stage consistent across the line and bar charts.
const traffic = { views: "#9a9a9a", starts: "#525252", submits: "#111111" };
const slices = ["#111111", "#929292", "#525252", "#cdcdcd", "#707070", "#333333"];

const theme = createTheme({
  typography: { htmlFontSize: 14, fontSize: 14, fontFamily: "Inter, system-ui, sans-serif" },
  palette: {
    mode: "light",
    primary: { main: "#111111" },
    secondary: { main: "#525252" },
    text: { primary: "#111111", secondary: "#525252" },
    background: { default: "#ffffff", paper: "#ffffff" },
  },
});

const rangeOptions = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All time" },
];

const linkColumns = [
  ["title", "Form"], ["views", "Views"], ["starts", "Starts"], ["submits", "Submits"],
  ["uniqueVisitors", "Unique"], ["startRate", "Start rate"], ["conversionRate", "Conversion"],
] as const;
type LinkSort = typeof linkColumns[number][0];

export function LinkTrackingDashboardView({
  surveyId,
  forms,
}: {
  surveyId: string;
  forms: Form[];
}) {
  const [range, setRange] = useState("30");
  const [formFilter, setFormFilter] = useState("all");
  const [data, setData] = useState<LinkTrackingDashboard>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const request = useRef(0);
  const [sort, setSort] = useState<{ key: LinkSort; asc: boolean }>();
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ range });
      if (formFilter !== "all") query.set("formId", formFilter);
      const next = await api<LinkTrackingDashboard>(`analytics/${encodeURIComponent(surveyId)}?${query}`);
      if (current === request.current) setData(next);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [surveyId, range, formFilter]);

  useEffect(() => { void load(); }, [load]);

  const seriesLabels = useMemo(() => (data?.series || []).map(point => formatDay(point.date)), [data]);
  const pieDevices = useMemo(() => (data?.devices || []).map((item, index) => ({
    id: index, value: item.value, label: item.label, color: slices[index % slices.length],
  })), [data]);
  const pieReferrers = useMemo(() => (data?.referrers || []).map((item, index) => ({
    id: index, value: item.value, label: item.label, color: slices[index % slices.length],
  })), [data]);

  async function copyLink(form: Form) {
    await navigator.clipboard.writeText(publicFormUrl(window.location.origin, form.surveyId, form.id));
    toast("Form link copied.");
  }

  const totals = data?.totals || { views: 0, starts: 0, submits: 0, uniqueVisitors: 0, conversionRate: 0, startRate: 0 };
  const formRows = [...(data?.forms ?? [])];
  if (sort) {
    formRows.sort((a, b) => {
      const delta = sort.key === "title"
        ? a.title.localeCompare(b.title, undefined, { numeric: true })
        : a[sort.key] - b[sort.key];
      return sort.asc ? delta : -delta;
    });
  }
  const hasTraffic = totals.views > 0 || totals.starts > 0 || totals.submits > 0;

  return (
    <ThemeProvider theme={theme}>
      <div className="stack link-dashboard">
        <div className="section-head link-dash-head">
          <div>
            <h2>Survey performance</h2>
            <p className="muted">Live tracking from shared form links — views, starts, and submissions.</p>
          </div>
          <div className="actions link-dash-controls">
            <label className="field-label link-filter">
              Range
              <SelectBox label="Date range" value={range} onChange={setRange} options={rangeOptions} />
            </label>
            <label className="field-label link-filter">
              Form
              <SelectBox
                label="Form"
                value={formFilter}
                onChange={setFormFilter}
                options={[{ value: "all", label: "All forms" }, ...forms.map(f => ({ value: f.id, label: f.title }))]}
              />
            </label>
            <IconBtn tip="Refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={16} /></IconBtn>
          </div>
        </div>

        {loading ? <div role="status" className="table-placeholder">Loading dashboard…<div className="row-skeleton" aria-hidden="true" /></div>
          : error ? <p className="error" role="alert">{error} <button className="link" onClick={() => void load()}>Retry</button></p>
          : <>
        <div className="kpi-grid link-kpi-grid">
          <Kpi label="Link views" value={String(totals.views)} hint={`${totals.uniqueVisitors} unique visitors`} icon={<Eye size={16} />} />
          <Kpi label="Started" value={String(totals.starts)} hint={`${totals.startRate}% of views begin answering`} icon={<MousePointerClick size={16} />} />
          <Kpi label="Submitted" value={String(totals.submits)} hint={`${totals.conversionRate}% view → submit`} icon={<Send size={16} />} />
          <Kpi label="Conversion" value={`${totals.conversionRate}%`} hint="Completed responses from link opens" icon={<Users size={16} />} />
        </div>

        {!hasTraffic ? (
          <div className="panel empty">
            <div className="empty-icon"><Activity /></div>
            <h2>No activity in this period</h2>
            <p className="muted">Try a wider date range or copy a form link below to start collecting responses.</p>
          </div>
        ) : data ? (
          <>
            <div className="link-chart-grid">
              <div className="panel link-chart-panel">
                <div className="link-chart-head">
                  <h3>Traffic over time</h3>
                  <p className="muted">Daily views, starts, and submissions</p>
                </div>
                <div className="link-chart">
                  <LineChart
                    height={280}
                    series={[
                      { id: "views", data: data.series.map(p => p.views), label: "Views", color: traffic.views, curve: "monotoneX", showMark: false },
                      { id: "starts", data: data.series.map(p => p.starts), label: "Starts", color: traffic.starts, curve: "monotoneX", showMark: false },
                      { id: "submits", data: data.series.map(p => p.submits), label: "Submits", color: traffic.submits, curve: "monotoneX", showMark: false },
                    ]}
                    xAxis={[{ scaleType: "point", data: seriesLabels }]}
                    yAxis={[{ min: 0, tickMinStep: 1 }]}
                    margin={{ left: 40, right: 16, top: 40, bottom: 30 }}
                    grid={{ horizontal: true }}
                  />
                </div>
              </div>

              <div className="panel link-chart-panel">
                <div className="link-chart-head">
                  <h3>Form funnel</h3>
                  <p className="muted">Views vs starts vs submits by form</p>
                </div>
                <div className="link-chart">
                  <BarChart
                    height={280}
                    series={[
                      { data: data.forms.map(f => f.views), label: "Views", color: traffic.views },
                      { data: data.forms.map(f => f.starts), label: "Starts", color: traffic.starts },
                      { data: data.forms.map(f => f.submits), label: "Submits", color: traffic.submits },
                    ]}
                    xAxis={[{ scaleType: "band", data: data.forms.map(f => f.title.length > 18 ? f.title.slice(0, 16) + "…" : f.title) }]}
                    yAxis={[{ min: 0, tickMinStep: 1 }]}
                    margin={{ left: 40, right: 12, top: 40, bottom: 40 }}
                    grid={{ horizontal: true }}
                    borderRadius={4}
                  />
                </div>
              </div>
            </div>

            <div className="link-chart-grid link-chart-grid-split">
              <div className="panel link-chart-panel">
                <div className="link-chart-head">
                  <h3>Devices</h3>
                  <p className="muted">Where people open your links</p>
                </div>
                <div className="link-chart link-chart-pie">
                  {pieDevices.length ? (
                    <PieChart
                      series={[{
                        data: pieDevices,
                        innerRadius: 48,
                        outerRadius: 90,
                        paddingAngle: 2,
                        cornerRadius: 4,
                        highlightScope: { fade: "global", highlight: "item" },
                        valueFormatter: item => `${item.value} views`,
                      }]}
                      height={240}
                    />
                  ) : <p className="muted">No device data yet.</p>}
                </div>
              </div>
              <div className="panel link-chart-panel">
                <div className="link-chart-head">
                  <h3>Referrers</h3>
                  <p className="muted">Top sources sending traffic</p>
                </div>
                <div className="link-chart link-chart-pie">
                  {pieReferrers.length ? (
                    <PieChart
                      series={[{
                        data: pieReferrers,
                        innerRadius: 48,
                        outerRadius: 90,
                        paddingAngle: 2,
                        cornerRadius: 4,
                        highlightScope: { fade: "global", highlight: "item" },
                        valueFormatter: item => `${item.value} views`,
                      }]}
                      height={240}
                    />
                  ) : <p className="muted">No referrer data yet.</p>}
                </div>
              </div>
            </div>
          </>
        ) : null}

        <div className="panel">
          <div className="link-chart-head">
            <h3>Form links</h3>
            <p className="muted">Share these links to track opens and conversions on this dashboard</p>
          </div>
          <div className="table-wrap">
            <table className="link-table">
              <thead>
                <tr>
                  {linkColumns.map(([key, label]) => (
                    <th key={key} scope="col" aria-sort={sort?.key === key ? (sort.asc ? "ascending" : "descending") : "none"}>
                      <button onClick={() => setSort({ key, asc: sort?.key === key ? !sort.asc : key === "title" })}>
                        {label}
                        {sort?.key !== key ? <ArrowUpDown size={14} /> : sort.asc ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                      </button>
                    </th>
                  ))}
                  <th>Link</th>
                </tr>
              </thead>
              <tbody>
                {formRows.length ? formRows.map(row => {
                  const form = forms.find(f => f.id === row.formId);
                  return (
                    <tr key={row.formId}>
                      <td><strong>{row.title}</strong></td>
                      <td>{row.views}</td>
                      <td>{row.starts}</td>
                      <td>{row.submits}</td>
                      <td>{row.uniqueVisitors}</td>
                      <td>{row.startRate}%</td>
                      <td><span className="badge green-badge">{row.conversionRate}%</span></td>
                      <td>
                        {form ? (
                          <div className="actions">
                            <IconBtn tip="Copy tracked link" onClick={() => void copyLink(form)}><Copy size={14} /></IconBtn>
                            <IconLink tip="Open form" href={publicFormPath(form.surveyId, form.id)} target="_blank" rel="noreferrer"><ExternalLink size={14} /></IconLink>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr><td colSpan={8} className="muted">Create a form to start tracking links.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="section-head link-chart-head">
            <div>
              <h3>Recent activity</h3>
              <p className="muted">Latest live events from form links</p>
            </div>
            <Button onClick={() => setShowAllActivity(true)}>Load more</Button>
          </div>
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
                <ActivityRows rows={data?.recent || []} />
              </tbody>
            </table>
          </div>
        </div>

        </>}
        {showAllActivity ? (
          <ActivityExplorer surveyId={surveyId} forms={forms} onClose={() => { setShowAllActivity(false); void load(); }} />
        ) : null}
      </div>
    </ThemeProvider>
  );
}
