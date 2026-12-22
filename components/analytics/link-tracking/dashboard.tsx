"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { BarChart } from "@mui/x-charts/BarChart";
import { LineChart } from "@mui/x-charts/LineChart";
import { PieChart } from "@mui/x-charts/PieChart";
import { Activity, Copy, ExternalLink, Eye, MousePointerClick, RefreshCw, Send, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Form, LinkTrackingDashboard } from "@/lib/types";
import { publicFormPath, publicFormUrl } from "@/lib/routing/routes";
import { Button, IconBtn, IconLink, SelectBox, chartColors, toast } from "@/components/ui";
import { formatDay } from "./format";
import { Kpi } from "./kpi";
import { ActivityExplorer, ActivityRows } from "./activity-explorer";

const theme = createTheme({
  typography: { fontFamily: "Inter, system-ui, sans-serif" },
  palette: {
    mode: "light",
    primary: { main: "#111111" },
    secondary: { main: "#4a4a4a" },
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

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ range });
      if (formFilter !== "all") query.set("formId", formFilter);
      setData(await api<LinkTrackingDashboard>(`analytics/${encodeURIComponent(surveyId)}?${query}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [surveyId, range, formFilter]);

  useEffect(() => { void load(); }, [load]);

  const seriesLabels = useMemo(() => (data?.series || []).map(point => formatDay(point.date)), [data]);
  const pieDevices = useMemo(() => (data?.devices || []).map((item, index) => ({
    id: index, value: item.value, label: item.label, color: chartColors[index % chartColors.length],
  })), [data]);
  const pieReferrers = useMemo(() => (data?.referrers || []).map((item, index) => ({
    id: index, value: item.value, label: item.label, color: chartColors[(index + 1) % chartColors.length],
  })), [data]);

  async function copyLink(form: Form) {
    await navigator.clipboard.writeText(publicFormUrl(window.location.origin, form.surveyId, form.id));
    toast("Form link copied.");
  }

  if (error && !data) {
    return <div className="panel empty"><h2>Dashboard unavailable</h2><p className="muted" role="alert">{error}</p><Button onClick={() => void load()}>Retry</Button></div>;
  }

  const totals = data?.totals || { views: 0, starts: 0, submits: 0, uniqueVisitors: 0, conversionRate: 0, startRate: 0 };
  const formRows = data?.forms || forms.map(f => ({
    formId: f.id, title: f.title, views: 0, starts: 0, submits: 0, uniqueVisitors: 0, conversionRate: 0, startRate: 0,
  }));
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

        {loading && !data ? <div role="status"><div className="loading-bar" aria-hidden><span /></div><p className="muted">Loading dashboard…</p></div> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}

        <div className="kpi-grid link-kpi-grid">
          <Kpi label="Link views" value={String(totals.views)} hint={`${totals.uniqueVisitors} unique visitors`} icon={<Eye size={16} />} />
          <Kpi label="Started" value={String(totals.starts)} hint={`${totals.startRate}% of views begin answering`} icon={<MousePointerClick size={16} />} />
          <Kpi label="Submitted" value={String(totals.submits)} hint={`${totals.conversionRate}% view → submit`} icon={<Send size={16} />} />
          <Kpi label="Conversion" value={`${totals.conversionRate}%`} hint="Completed responses from link opens" icon={<Users size={16} />} />
        </div>

        {!hasTraffic ? (
          <div className="panel empty">
            <div className="empty-icon"><Activity /></div>
            <h2>Waiting for real traffic</h2>
            <p className="muted">Open or share a form link below. Each open, first answer, and submit updates these charts.</p>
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
                      { data: data.series.map(p => p.views), label: "Views", color: chartColors[0], curve: "monotoneX", showMark: false },
                      { data: data.series.map(p => p.starts), label: "Starts", color: chartColors[2], curve: "monotoneX", showMark: false },
                      { data: data.series.map(p => p.submits), label: "Submits", color: "#7a9a00", curve: "monotoneX", showMark: false },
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
                      { data: data.forms.map(f => f.views), label: "Views", color: chartColors[0] },
                      { data: data.forms.map(f => f.starts), label: "Starts", color: chartColors[2] },
                      { data: data.forms.map(f => f.submits), label: "Submits", color: "#7a9a00" },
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
                  <th>Form</th>
                  <th>Views</th>
                  <th>Starts</th>
                  <th>Submits</th>
                  <th>Unique</th>
                  <th>Start rate</th>
                  <th>Conversion</th>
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

        {showAllActivity ? (
          <ActivityExplorer surveyId={surveyId} forms={forms} onClose={() => { setShowAllActivity(false); void load(); }} />
        ) : null}
      </div>
    </ThemeProvider>
  );
}
