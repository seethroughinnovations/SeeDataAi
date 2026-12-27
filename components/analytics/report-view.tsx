"use client";
import { ROW_LIMIT } from "@/lib/row-limit";
import { useCallback, useEffect, useState } from "react";
import { Check, Ellipsis, Printer, Download, FileChartColumn, RefreshCw, Save } from "lucide-react";
import type { DocumentBlock, GeneralBrief, InferentialBrief, Report, WorkspaceDocument } from "@/lib/types";
import { reportTypes, type ReportType } from "@/lib/types";
import { findReport, reportTypeShort } from "@/lib/reports/keys";
import { api } from "@/lib/api";
import { downloadDocx, inferentialDocxName } from "@/lib/export/inferential-docx";
import { generalDocxName } from "@/lib/export/general-docx";
import { reportDocumentBlocks } from "@/lib/reports/document-blocks";
import { AiIcon, Button, Tip, toast } from "@/components/ui";
import { DocumentSidebar } from "@/components/documents/document-sidebar";
import { GeneralDocxPreview, InferentialDocxPreview } from "@/components/reports/docx-report-preview";
import { ReportHistory, ReportLoading } from "@/components/reports/report-history";
import { GeneralSetup } from "@/components/reports/general-setup";
import { ReportChartView } from "@/components/charts/report-chart";
import { InferentialSetup } from "@/components/reports/inferential-setup";

export function ReportView({
  reports,
  scopePrefix,
  count,
  generate,
  busy,
  surveyId,
  formId,
  sourceId,
}: {
  reports: Record<string, Report>;
  scopePrefix: string;
  count: number;
  generate: (type: ReportType, brief?: InferentialBrief, generalBrief?: GeneralBrief) => void;
  busy: boolean;
  surveyId: string;
  formId: string | null;
  sourceId?: string | null;
}) {
  const types = Object.keys(reportTypes) as ReportType[];
  const [selectedBlock, setSelectedBlock] = useState<DocumentBlock>();
  const [type, setType] = useState<ReportType>(
    () => types.find(t => findReport(reports, scopePrefix, t)) || "descriptive",
  );
  const [saving, setSaving] = useState(false);
  const [docxBlob, setDocxBlob] = useState<Blob>();
  const [setup, setSetup] = useState(false);
  const latest = findReport(reports, scopePrefix, type);
  const [previous, setPrevious] = useState<Report>();
  const report = previous ?? latest;
  function selectVersion(version?: Report) {
    if (version?.id !== previous?.id) setDocxBlob(undefined);
    setPrevious(version);
    setSetup(false);
  }
  const typeLabel = reportTypes[type];
  const inferential = report?.data.inferential;
  const general = report?.data.general;
  const onDocxBlob = useCallback((value: Blob | undefined) => setDocxBlob(value), []);
  const interviewing = (type === "inferential" || type === "general") && Boolean(count) && setup;

  useEffect(() => {
    if ((type === "inferential" || type === "general") && count && !report && !busy) setSetup(true);
  }, [type, count, report, busy]);

  function startGenerate(next: ReportType) {
    if (next === "inferential" || next === "general") {
      setSetup(true);
      return;
    }
    selectVersion();
    generate(next);
  }

  function finishInferential(brief: InferentialBrief) {
    setSetup(false);
    selectVersion();
    generate("inferential", brief);
  }

  function finishGeneral(brief: GeneralBrief) {
    setSetup(false);
    selectVersion();
    generate("general", undefined, brief);
  }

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

  if (busy) return <ReportLoading title={`Generating your ${reportTypeShort[type].toLowerCase()} report`}
    detail={`Analysing ${count.toLocaleString()} ${sourceId ? "rows" : "responses"}. This version will be saved to history automatically.`} />;

  const toolbar = (
    <div className="report-toolbar no-print">
      <div className="report-toolbar-main">
        <div className="report-toolbar-copy">
          <span className="eyebrow"><AiIcon size={12} /> AI Report</span>
          <h2 className="report-toolbar-title">{typeLabel}</h2>
          <p className="muted">
            {report
              ? <>{previous ? "Previous version" : "Latest version"} · {new Date(report.generatedAt).toLocaleString()} · {report.responseCount} {sourceId ? (report.responseCount === 1 ? "row" : "rows") : (report.responseCount === 1 ? "response" : "responses")} analyzed</>
              : type === "general"
                ? <>Reports use up to {ROW_LIMIT} of the latest {sourceId ? "rows" : "responses"}. Choose the variables to describe, their charts, and the comparisons, then generate and save.</>
                : <>Reports use up to {ROW_LIMIT} of the latest {sourceId ? "rows" : "responses"} across your selection.</>}
          </p>
        </div>
        <div className="report-action-buttons">
          {latest && report && <ReportHistory latest={latest} current={report} label={typeLabel} select={selectVersion} />}
          {previous && <Button onClick={() => selectVersion()}>View latest</Button>}
          {report && <>
            <Button onClick={() => window.print()} disabled={busy || saving}><Printer />Print</Button>
            {inferential && <Button onClick={() => docxBlob && downloadDocx(docxBlob, inferentialDocxName(inferential))} disabled={!docxBlob || busy || saving}><Download />Download DOCX</Button>}
            {general && <Button onClick={() => docxBlob && downloadDocx(docxBlob, generalDocxName(general))} disabled={!docxBlob || busy || saving}><Download />Download DOCX</Button>}
            <Button onClick={() => void saveToDocuments()} disabled={busy || saving}><Save />{saving ? "Saving…" : "Save"}</Button>
            <Button variant="primary" disabled={!count || busy || interviewing} onClick={() => startGenerate(type)}>
              <RefreshCw className={busy ? "spin" : undefined} />{busy ? "Re-running…" : "Re-run report"}
            </Button>
          </>}
          {!report && !interviewing && (
            <Button variant="primary" disabled={!count || busy} onClick={() => startGenerate(type)}>
              <FileChartColumn />{busy ? "Generating…" : "Generate & save"}
            </Button>
          )}
        </div>
      </div>
      {(busy || saving) && <div className="loading-bar" role="progressbar" aria-label={busy ? "Generating report" : "Saving report"}><span /></div>}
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
              onClick={() => { if (t !== type) { setDocxBlob(undefined); selectVersion(); } setType(t); setSetup((t === "inferential" || t === "general") && !findReport(reports, scopePrefix, t)); }}
            >
              <span>{reportTypeShort[t]}</span>
              {saved && <Check className="report-type-saved" aria-label="Saved" />}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (interviewing) {
    return (
      <div className="stack report-view">
        {toolbar}
        {type === "general" ? <GeneralSetup
          surveyId={surveyId}
          formId={formId}
          sourceId={sourceId}
          busy={busy}
          initial={report?.data.generalBrief}
          onCancel={report ? () => setSetup(false) : undefined}
          onReady={finishGeneral}
        /> : <InferentialSetup
          surveyId={surveyId}
          formId={formId}
          sourceId={sourceId}
          busy={busy}
          onCancel={report ? () => setSetup(false) : undefined}
          onReady={finishInferential}
        />}
      </div>
    );
  }

  if (!report) {
    return (
      <div className="stack report-view">
        {toolbar}
        <div className="panel empty report-empty">
          <FileChartColumn className="report-icon" />
          <h2>No {reportTypeShort[type].toLowerCase()} report yet</h2>
          <p className="muted">
            {count
              ? type === "inferential"
                ? `Answer a few questions, then generate an inferential report from ${count} recorded ${sourceId ? (count === 1 ? "row" : "rows") : (count === 1 ? "response" : "responses")}.`
                : type === "general"
                  ? `Choose the variables to describe, their charts, and the comparisons, then generate a general survey report from ${count} recorded ${sourceId ? (count === 1 ? "row" : "rows") : (count === 1 ? "response" : "responses")}.`
                : `Generate a ${typeLabel.toLowerCase()} from ${count} recorded ${sourceId ? (count === 1 ? "row" : "rows") : (count === 1 ? "response" : "responses")}. It saves automatically so you can switch types and preview later.`
              : sourceId ? "Import rows before generating a report." : "Collect responses or import data before generating a report."}
          </p>
          <Button variant="primary" disabled={!count || busy} onClick={() => startGenerate(type)}>
            <FileChartColumn />{busy ? "Generating…" : type === "inferential" ? "Start questions" : type === "general" ? "Choose variables and charts" : "Generate & save"}
          </Button>
        </div>
      </div>
    );
  }

  const data = report.data;
  if (data.general) {
    return (
      <div className="stack report-view">
        {toolbar}
        <GeneralDocxPreview report={data.general} key={report.id + report.generatedAt} onBlob={onDocxBlob} />
      </div>
    );
  }
  if (data.inferential) {
    return (
      <div className="stack report-view">
        {toolbar}
        <InferentialDocxPreview report={data.inferential} key={report.id + report.generatedAt} onBlob={onDocxBlob} />
      </div>
    );
  }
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
        return <div className="panel report-section" key={i}>{menu({ type: "chart", title: c.title, text: [c.subtitle, c.insight].filter(Boolean).join("\n\n"), chart: { type: c.type, labels: c.labels, values: c.values, metricLabel: c.metricLabel, series: c.series, errors: c.errors } })}<h3>{c.title}</h3><p className="muted">{c.subtitle}</p>
          <ReportChartView chart={c} /><p className="muted">{c.insight}</p></div>;
      })}</div>
      {data.tables.map((t, i) => <div className="panel report-section" key={i}>{menu({ type: "table", title: t.title, text: t.description, headers: t.headers, rows: t.rows })}<h3>{t.title}</h3><p className="muted">{t.description}</p><div className="table-wrap"><table><thead><tr>{t.headers.map((h,j) => <th key={j}>{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r,j) => <tr key={j}>{r.map((v,k) => <td key={k}>{v}</td>)}</tr>)}</tbody></table></div></div>)}
      <div className="panel stack-sm"><h3>Key findings</h3>{data.keyFindings.map((f,i) => <div className="report-section report-item" key={i}>{menu({ type: "text", title: f.title, text: [f.detail, f.evidence, f.sentiment].filter(Boolean).join("\n\n") })}<strong>{f.title}</strong><p>{f.detail}</p><p className="muted">{f.evidence}</p></div>)}</div>
      <div className="panel stack-sm"><h3>Recommendations</h3>{data.recommendations.map((r,i) => <div className="report-section report-item" key={i}>{menu({ type: "text", title: r.title, text: [r.priority, r.action, r.owner, r.expectedImpact].filter(Boolean).join("\n\n") })}<span className="badge">{r.priority}</span> <strong>{r.title}</strong><p>{r.action}</p><p className="muted">{r.owner} · {r.expectedImpact}</p></div>)}</div>
      {selectedBlock && <DocumentSidebar key={selectedBlock.id} block={selectedBlock} close={() => setSelectedBlock(undefined)} />}
    </div>
  );
}
