"use client";
import { ROW_LIMIT } from "@/lib/row-limit";
import { useState } from "react";
import { Ellipsis, Printer, Download, FileChartColumn, RefreshCw, Save } from "lucide-react";
import type { GeneralBrief, Report, WorkspaceDocument } from "@/lib/types";
import { reportTypes } from "@/lib/types";
import { findReport } from "@/lib/reports/keys";
import { api } from "@/lib/api";
import { downloadDocx } from "@/lib/export/inferential-docx";
import { generalDocxName } from "@/lib/export/general-docx";
import { reportDocumentBlocks } from "@/lib/reports/document-blocks";
import { Button, toast } from "@/components/ui";
import { Menu } from "@base-ui/react/menu";
import { GeneralDocxPreview } from "@/components/reports/docx-report-preview";
import { ReportHistory, ReportLoading } from "@/components/reports/report-history";
import { GeneralSetup } from "@/components/reports/general-setup";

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
  generate: (brief: GeneralBrief) => Promise<void>;
  busy: boolean;
  surveyId: string;
  formId: string | null;
  sourceId?: string | null;
}) {
  const type = "general";
  const [draft, setDraft] = useState<GeneralBrief>();
  const [saving, setSaving] = useState(false);
  const [docxBlob, setDocxBlob] = useState<Blob>();
  const [setup, setSetup] = useState(false);
  const latest = findReport(reports, scopePrefix, type);
  const [previous, setPrevious] = useState<Report>();
  const report = previous ?? latest;
  function selectVersion(version?: Report) {
    if (version?.id !== previous?.id) setDocxBlob(undefined);
    setDraft(undefined);
    setPrevious(version);
    setSetup(false);
  }
  const typeLabel = reportTypes[type];
  const general = report?.data.general;
  const unit = sourceId ? "row" : "response";
  const sample = Math.min(count, ROW_LIMIT);
  const sampleLabel = `${sample < count ? "Latest " : ""}${sample.toLocaleString()} ${unit}${sample === 1 ? "" : "s"}`;

  async function saveToDocuments() {
    if (!report) return;
    setSaving(true);
    try {
      const title = report.data.reportTitle || typeLabel;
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

  if (busy) return <ReportLoading title="Generating your statistical report"
    detail={`Analyzing ${sampleLabel}. This version will be saved to history automatically.`} />;

  if (!general && !count) return <div className="panel empty report-empty">
    <FileChartColumn size={28} /><h2>{typeLabel}</h2>
    <p className="muted">{sourceId ? "Import rows to generate a report." : "Collect responses or import data to generate a report."}</p>
  </div>;

  if (setup || !latest || !report || !general) return <GeneralSetup
    surveyId={surveyId} formId={formId} sourceId={sourceId} busy={busy} sampleLabel={sampleLabel}
    initial={draft ?? report?.data.generalBrief}
    onCancel={general ? () => selectVersion(previous) : undefined}
    onReady={async brief => {
      setDraft(brief);
      setSetup(true);
      try {
        await generate(brief);
        selectVersion();
      } catch (error) {
        toast((error as Error).message || "Could not generate report.", { type: "error" });
      }
    }}
  />;

  const date = new Date(report.generatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return <div className="stack report-view statistical-view">
    <header className="stat-header no-print">
      <div>
        <h2>{typeLabel}</h2>
        <p className="muted">{previous ? "Previous version" : "Latest version"} · {date} · {report.responseCount} {unit}{report.responseCount === 1 ? "" : "s"} analyzed</p>
      </div>
      <div className="report-action-buttons">
        {previous && <Button onClick={() => selectVersion()}>View latest</Button>}
        <ReportHistory latest={latest} current={report} label={typeLabel} select={selectVersion} unit={unit} />
        <Button onClick={() => docxBlob && downloadDocx(docxBlob, generalDocxName(general))} disabled={!docxBlob}>
          <Download /> Download DOCX
        </Button>
        <Menu.Root>
          <Menu.Trigger className="btn btn-secondary report-more" aria-label="More report actions"><Ellipsis /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={6} className="survey-menu-position">
              <Menu.Popup className="survey-menu report-options">
                <Menu.Item onClick={() => window.print()}><Printer size={16} /> Print</Menu.Item>
                <Menu.Item disabled={saving} onClick={() => void saveToDocuments()}><Save size={16} /> Save to Documents</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <Button variant="primary" disabled={!count} onClick={() => { setDocxBlob(undefined); setSetup(true); }}>
          <RefreshCw /> Re-run report
        </Button>
      </div>
    </header>
    <GeneralDocxPreview report={general} key={report.id + report.generatedAt} onBlob={setDocxBlob} />
  </div>;
}
