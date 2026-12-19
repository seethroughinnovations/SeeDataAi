"use client";
import type { Form, Survey, Workspace } from "@/lib/types";
import { publicFormPath } from "@/lib/routing/routes";
import { Button, Modal } from "@/components/ui";
import { PdfStudio } from "@/components/forms/pdf-studio";
import { ImportCsvModal } from "@/components/import/csv-import";
import { surveyImportSampleCsv } from "@/lib/csv";

export function WorkspaceModals({
  modal,
  editing,
  name,
  description,
  busy,
  deleteTarget,
  data,
  published,
  form,
  conflict,
  pdf,
  importOpen,
  surveyId,
  importMode,
  importBusy,
  onName,
  onDescription,
  onCloseModal,
  onSaveSurvey,
  onAskDelete,
  onConfirmDelete,
  onClosePublished,
  onCopyPublished,
  onCloseConflict,
  onClosePdf,
  onImportMode,
  onCloseImport,
  onImportCsv,
}: {
  modal: "survey" | "delete" | null;
  editing?: Survey;
  name: string;
  description: string;
  busy: boolean;
  deleteTarget?: { kind: "surveys" | "forms" | "data-sources"; id: string };
  data?: Workspace;
  published: boolean;
  form?: Form;
  conflict?: Form;
  pdf?: Form;
  importOpen: boolean;
  surveyId: string;
  importMode: "form" | "data";
  importBusy: boolean;
  onName: (value: string) => void;
  onDescription: (value: string) => void;
  onCloseModal: () => void;
  onSaveSurvey: () => void;
  onAskDelete: (kind: "surveys" | "forms" | "data-sources", id: string) => void;
  onConfirmDelete: () => void;
  onClosePublished: () => void;
  onCopyPublished: () => void;
  onCloseConflict: () => void;
  onClosePdf: () => void;
  onImportMode: (mode: "form" | "data") => void;
  onCloseImport: () => void;
  onImportCsv: (file: File) => Promise<void>;
}) {
  return <>
    {modal === "survey" && <Modal title={editing ? "Edit survey" : "New survey"} onClose={onCloseModal}>
      <form className="stack survey-form" onSubmit={e => { e.preventDefault(); onSaveSurvey(); }}>
        <label className="field-label">Survey name<input data-initial-focus required value={name} onChange={e => onName(e.target.value)} /></label>
        <label className="field-label">Description (optional)<textarea value={description} onChange={e => onDescription(e.target.value)} /></label>
        <div className="actions survey-actions">
          {editing && <Button variant="danger" disabled={busy} onClick={() => onAskDelete("surveys", editing.id)}>Delete survey</Button>}
          <Button disabled={busy} onClick={onCloseModal}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>{busy ? "Saving…" : editing ? "Save changes" : "Create survey"}</Button>
        </div>
      </form></Modal>}
    {modal === "delete" && deleteTarget && <Modal title="Confirm deletion" onClose={onCloseModal}>
      <p>Delete “{deleteTarget.kind==="forms"?data?.forms.find(f=>f.id===deleteTarget.id)?.title:deleteTarget.kind==="data-sources"?data?.dataSources.find(s=>s.id===deleteTarget.id)?.title:data?.surveys.find(s=>s.id===deleteTarget.id)?.name}” and remove this {deleteTarget.kind === "surveys" ? "survey and all its forms and data" : deleteTarget.kind === "data-sources" ? "data table and its rows and reports" : "form"}{deleteTarget.kind === "data-sources" || deleteTarget.kind === "surveys" ? "" : " and its responses and reports"}? This cannot be undone.</p>
      <div className="actions"><Button onClick={onCloseModal}>Cancel</Button><Button variant="danger" disabled={busy} onClick={onConfirmDelete}>Delete</Button></div></Modal>}
    {published && form && <Modal title="Form published" onClose={onClosePublished}><p>{form.title} is ready to share.</p><div className="actions"><Button variant="primary" onClick={onCopyPublished}>Copy link</Button><a className="btn btn-copy" target="_blank" rel="noreferrer" href={publicFormPath(form.surveyId, form.id)}>Open form</a></div></Modal>}
    {conflict && <Modal title="The published form changed" onClose={onCloseConflict}><p>Your edits are still open. Review the current version before reloading.</p><h3>{conflict.title}</h3>{conflict.fields.map(f=><p key={f.id}>{f.label} · {f.type}</p>)}<Button onClick={onCloseConflict}>Keep editing</Button><Button onClick={()=>location.reload()}>Reload published version</Button></Modal>}
    {pdf && <PdfStudio form={pdf} onClose={onClosePdf} />}
    {importOpen && surveyId && <ImportCsvModal
      title="Import CSV"
      description={importMode === "data"
        ? "Upload a data CSV with column names as headers. Rows are stored as a standalone data table, without creating a form."
        : "Upload a data CSV with question labels as headers. Response rows are imported into a new form. You can also use Label, Type, Required, Options to define questions."}
      sampleName="survey-import-sample.csv"
      sampleCsv={surveyImportSampleCsv()}
      busy={importBusy}
      modes={[
        { id: "form", label: "Form", hint: "Create a form and import matching responses." },
        { id: "data", label: "Data table", hint: "Store the CSV as a table without creating a form." },
      ]}
      mode={importMode}
      onMode={id => onImportMode(id === "data" ? "data" : "form")}
      onClose={onCloseImport}
      onImport={onImportCsv}
    />}
  </>;
}
