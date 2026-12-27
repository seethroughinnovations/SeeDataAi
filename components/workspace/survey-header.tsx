"use client";
import type { ReactNode } from "react";
import { ArrowLeft, Copy, ExternalLink, FileDown, FileSpreadsheet, Lock, Plus, Share2, SquarePen, Upload } from "lucide-react";
import type { DataSource, Form, Survey } from "@/lib/types";
import { publicFormPath } from "@/lib/routing/routes";
import type { WorkspaceTab as Tab } from "@/lib/routing/routes";
import { AiBadge, Button } from "@/components/ui";

export function SurveyHeader({
  hub,
  survey,
  surveyId,
  form,
  draft,
  source,
  tab,
  busy,
  formsCount,
  sourcesCount,
  surveyTabs,
  canLeave,
  onOpenSurveys,
  onSelectSurvey,
  onSetTab,
  onImportCsv,
  onBlank,
  onShare,
  onCopy,
  onPdf,
  onEditSurvey,
  onNewSurvey,
  onCreateForm,
}: {
  hub: "surveys" | "documents" | "workspace";
  survey?: Survey;
  surveyId: string;
  form?: Form;
  draft?: Form;
  source?: DataSource;
  tab: Tab;
  busy: boolean;
  formsCount: number;
  sourcesCount: number;
  surveyTabs: ReactNode;
  canLeave: () => boolean;
  onOpenSurveys: () => void;
  onSelectSurvey: (id: string, nextTab?: Tab) => void;
  onSetTab: (tab: Tab) => void;
  onImportCsv: () => void;
  onBlank: () => void;
  onShare: (form: Form) => void;
  onCopy: (form: Form) => void;
  onPdf: (form: Form) => void;
  onEditSurvey: (survey: Survey) => void;
  onNewSurvey: () => void;
  onCreateForm: () => void;
}) {
  if (hub === "surveys") return <header className="topbar topbar-hub surveys-header">
    <div className="section-head top-head">
      <div className="top-head-copy">
        <h1>Surveys</h1>
        <p className="muted">Open a survey to manage forms and data.</p>
      </div>
      <div className="actions">
        <Button variant="primary" onClick={onNewSurvey}><Plus size={16} /> New survey</Button>
      </div>
    </div>
  </header>;
  if (hub !== "workspace" || !survey) return null;
  return <header className={`topbar${tab === "generate" ? " topbar-create" : ""}`}>
    {tab === "generate" ? <>
      <nav className="page-crumbs" aria-label="Breadcrumb">
        <button type="button" className="crumb-back" disabled={busy} onClick={() => onSelectSurvey(surveyId)} aria-label={`Back to ${survey.name}`}>
          <ArrowLeft size={16} />
        </button>
        <ol className="crumb-list">
          <li><button type="button" className="crumb-link" onClick={onOpenSurveys}>Surveys</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><button type="button" className="crumb-link" disabled={busy} onClick={() => onSelectSurvey(surveyId)}>{survey.name}</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><span className="crumb-current" aria-current="page">Create form</span></li>
        </ol>
      </nav>
      <div className="section-head top-head create-form-head">
        <div className="top-head-copy">
          <h1>Create form <AiBadge /></h1>
          <p className="muted">Create a form from a prompt or image.</p>
        </div>
        <div className="actions">
          <Button onClick={onImportCsv}><Upload size={16} /> Import CSV</Button>
          <Button onClick={onBlank}><Plus size={16} /> Start blank</Button>
        </div>
      </div>
      {surveyTabs}
    </> : form || draft ? <>
      <nav className="page-crumbs" aria-label="Breadcrumb">
        <button
          type="button"
          className="crumb-back"
          disabled={busy}
          onClick={() => {
            if (!canLeave()) return;
            if (form && !draft && tab !== "responses") onSetTab("responses");
            else onSelectSurvey(surveyId);
          }}
          aria-label={form && !draft && tab !== "responses" ? `Back to ${form.title} responses` : `Back to ${survey.name}`}
        >
          <ArrowLeft size={16} />
        </button>
        <ol className="crumb-list">
          <li><button type="button" className="crumb-link" onClick={onOpenSurveys}>Surveys</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><button type="button" className="crumb-link" disabled={busy} onClick={() => onSelectSurvey(surveyId)}>{survey.name}</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li>
            {form && !draft && tab !== "responses" ? (
              <button
                type="button"
                className="crumb-link"
                disabled={busy}
                onClick={() => { if (canLeave()) onSetTab("responses"); }}
              >
                {form.title}
              </button>
            ) : (
              <span className="crumb-current" aria-current="page">{draft?.title || form?.title || "Form"}</span>
            )}
          </li>
        </ol>
      </nav>
      <div className="section-head top-head"><div className="top-head-copy"><span className="pill">Form Workspace</span><h1 title={draft?.title || form?.title}>{draft?.title || form?.title}</h1><p className="muted" title={draft?.description || form?.description || undefined}>{draft?.description || form?.description || "\u00a0"}</p></div>
        {form && !draft && <div className="actions form-header-actions"><Button className="btn-copy" onClick={() => onShare(form)} title="Share form link"><Share2 size={15} /> Share</Button><Button className="btn-copy" onClick={() => onCopy(form)} title="Copy form link"><Copy size={15} /> Copy link</Button><a className="btn btn-copy" href={publicFormPath(form.surveyId, form.id)} target="_blank" rel="noreferrer" title="Open form in a new tab"><ExternalLink size={15} /> Open</a><Button className="btn-export" onClick={() => onPdf(form)}><FileDown size={15} /> PDF</Button></div>}</div>
      <nav className="tabs">
        {([["responses", "Responses", false], ["builder", "Form Builder", true], ["report", "AI Report", true]] as const).map(([key, label, ai]) =>
          <button key={key} className={tab === key ? "active" : ""} onClick={() => {if(tab!==key && canLeave()) onSetTab(key)}} disabled={!!draft && key !== "builder"}>{label}{ai && <AiBadge />}</button>)}
      </nav>
    </> : source ? <>
      <nav className="page-crumbs" aria-label="Breadcrumb">
        <button type="button" className="crumb-back" disabled={busy} onClick={() => onSelectSurvey(surveyId, "data")} aria-label={`Back to ${survey.name} data`}>
          <ArrowLeft size={16} />
        </button>
        <ol className="crumb-list">
          <li><button type="button" className="crumb-link" onClick={onOpenSurveys}>Surveys</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><button type="button" className="crumb-link" disabled={busy} onClick={() => onSelectSurvey(surveyId, "data")}>{survey.name}</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><span className="crumb-current" aria-current="page">{source.title}</span></li>
        </ol>
      </nav>
      <div className="section-head top-head"><div className="top-head-copy"><span className="pill">Data table</span><h1 title={source.title}>{source.title}</h1><p className="muted" title={source.description || "Imported CSV data for this survey."}>{source.description || "Imported CSV data for this survey."}</p></div></div>
      <nav className="tabs">
        <button className={tab !== "report" ? "active" : ""} onClick={() => { if (canLeave()) onSetTab("data"); }}><FileSpreadsheet size={16} /> Data</button>
        <button className={tab === "report" ? "active" : ""} onClick={() => { if (canLeave()) onSetTab("report"); }}>AI Report <AiBadge /></button>
      </nav>
    </> : <>
      <nav className="page-crumbs" aria-label="Breadcrumb">
        <button type="button" className="crumb-back" onClick={onOpenSurveys} aria-label="Back to all surveys">
          <ArrowLeft size={16} />
        </button>
        <ol className="crumb-list">
          <li><button type="button" className="crumb-link" onClick={onOpenSurveys}>Surveys</button></li>
          <li aria-hidden="true" className="crumb-sep">/</li>
          <li><span className="crumb-current" aria-current="page">{survey.name}</span></li>
        </ol>
      </nav>
      <div className="section-head top-head"><div className="top-head-copy"><span className="pill"><FileSpreadsheet size={12} /> Survey Workspace</span><h1 title={survey.name}>{survey.name}</h1>
        <p className="muted" title={survey.description || "Create forms, import CSV data, and review responses together."}>{survey.description || "Create forms, import CSV data, and review responses together."}</p></div>
        <div className="actions"><Button className="btn-edit" onClick={() => onEditSurvey(survey)}><SquarePen />Edit survey</Button><Button className="btn-export" onClick={onImportCsv}><Upload size={16} /> Import CSV</Button><Button variant="primary" onClick={onCreateForm}><Plus size={16} /> Create form <AiBadge /></Button></div></div>
      {surveyTabs}
    </>}
  </header>;
}
