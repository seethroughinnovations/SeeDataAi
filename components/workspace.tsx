"use client";
import { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckCircle2, Copy, ExternalLink, FileBarChart, FileDown, FileSpreadsheet, Files, FolderPlus, LogOut, Menu, Plus, Share2, Sparkles, Table2, Trash2, X } from "lucide-react";
import { api } from "../lib/api";
import type { Form, ReportType, Survey, Workspace } from "../lib/types";
import { Button, Modal } from "./ui";
import { FormEditor, newField } from "./editor";
import { PdfStudio } from "./pdf-studio";
import { ReportView, ResponseTable } from "./analytics";
import { DocumentSidebar } from "./document-sidebar";

type Tab = "forms" | "responses" | "builder" | "report" | "generate";
export function WorkspaceApp() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<Workspace>();
  const [surveyId, setSurveyId] = useState("");
  const [formId, setFormId] = useState("");
  const [tab, setTab] = useState<Tab>("forms");
  const [draft, setDraft] = useState<Form>();
  const [modal, setModal] = useState<"survey" | "delete" | null>(null);
  const [editing, setEditing] = useState<Survey>();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "surveys" | "forms"; id: string }>();
  const [pdf, setPdf] = useState<Form>();
  const [mobile, setMobile] = useState(false);
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [image, setImage] = useState("");
  const [drag, setDrag] = useState(false);

  const refresh = useCallback(async () => {
    const next = await api<Workspace>("workspace");
    setData(next);
    setSurveyId(old => next.surveys.some(s => s.id === old) ? old : next.surveys[0]?.id || "");
  }, []);
  useEffect(() => {
    const legacy = window.location.hash.match(/^#\/form\/([^/]+)\/([^/]+)/);
    if (legacy) { window.location.replace(`/form/${encodeURIComponent(legacy[1])}/${encodeURIComponent(legacy[2])}`); return; }
    api<{ authenticated: boolean }>("session").then(async result => {
      setSignedIn(result.authenticated);
      if (result.authenticated) await refresh();
    }).catch(e => { setNotice(e.message); setSignedIn(false); });
  }, [refresh]);
  async function run(work: () => Promise<void>) {
    setBusy(true); setNotice("");
    try { await work(); } catch (e) { setNotice((e as Error).message); }
    finally { setBusy(false); }
  }
  const survey = data?.surveys.find(s => s.id === surveyId);
  const form = data?.forms.find(f => f.id === formId);
  const forms = data?.forms.filter(f => f.surveyId === surveyId) || [];
  const count = forms.reduce((n, f) => n + (data?.counts[f.id] || 0), 0);
  function selectSurvey(id: string) { setSurveyId(id); setFormId(""); setDraft(undefined); setTab("forms"); setMobile(false); }
  function selectForm(f: Form, target: Tab = "responses") { setFormId(f.id); setDraft(undefined); setTab(target); }
  function surveyModal(s?: Survey) {
    setEditing(s); setName(s?.name || ""); setDescription(s?.description || ""); setModal("survey");
  }
  function blank() {
    setDraft({ id: "", surveyId, title: "Untitled Form", description: "", fields: [newField()], createdAt: "", version: 0 });
    setFormId(""); setTab("builder");
  }
  async function save(formToSave: Form) {
    const result = await api<{ id: string }>(formToSave.version ? `forms/${formToSave.id}` : "forms", formToSave.version ? "PUT" : "POST", formToSave);
    await refresh(); setDraft(undefined); setFormId(result.id); setTab("responses"); setNotice("Form saved.");
  }
  async function generate() {
    const result = await api<Pick<Form, "title" | "description" | "fields">>("ai/form", "POST", { prompt, image: image || undefined });
    setDraft({ ...result, id: "", surveyId, createdAt: "", version: 0 }); setFormId(""); setTab("builder");
  }
  function loadImage(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setNotice("Choose a PNG, JPEG or WebP image under 5 MB."); return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result)); reader.readAsDataURL(file);
  }
  function askDelete(kind: "surveys" | "forms", id: string) { setDeleteTarget({ kind, id }); setModal("delete"); }
  async function copy(f: Form) {
    await navigator.clipboard.writeText(`${window.location.origin}/form/${f.surveyId}/${f.id}`);
    setNotice("Form link copied.");
  }
  async function share(f: Form) {
    const url = `${window.location.origin}/form/${f.surveyId}/${f.id}`;
    if (!navigator.share) { await copy(f); return; }
    try { await navigator.share({ title: f.title, url }); }
    catch (error) { if (error instanceof Error && error.name === "AbortError") return; throw error; }
  }
  function generateReport(reportType: ReportType) {
    void run(async () => {
      await api("ai/report", "POST", { surveyId, formId: formId || null, reportType });
      await refresh(); setNotice("AI report generated.");
    });
  }
  if (signedIn === null) return <div className="login-page">Loading workspace…</div>;
  if (!signedIn) return <main className="login-page"><form className="panel login-card stack" onSubmit={e => {
    e.preventDefault(); void run(async () => {
      await api("session", "POST", { password }); setSignedIn(true); await refresh(); setPassword("");
    });
  }}><Brand /><h1>Sign in to your workspace</h1><p className="muted">Access See Through.</p>
    <label className="field-label">Admin password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    {notice && <p className="error" role="alert">{notice}</p>}<Button variant="primary" disabled={busy}>Sign in</Button>
  </form></main>;
  return <div className="shell">
    {mobile && <button className="sidebar-backdrop" aria-label="Close menu" onClick={() => setMobile(false)} />}
    <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
      <div className="brand-row"><button onClick={() => selectSurvey(surveyId)}><Brand /></button><button className="icon-btn mobile-only" onClick={() => setMobile(false)} aria-label="Close menu"><X size={18} /></button></div>
      <div className="sidebar-action"><Button variant="primary" onClick={() => surveyModal()}><FolderPlus size={17} /> New Survey</Button></div>
      <div className="sidebar-list"><div className="section-head"><span className="field-label">Surveys</span><span className="badge">{data?.surveys.length || 0}</span></div>
        {data?.surveys.map(s => <button className={`survey-link ${s.id === surveyId ? "selected" : ""}`} key={s.id} onClick={() => selectSurvey(s.id)}>
          <FileSpreadsheet size={17} /><span>{s.name}</span></button>)}
      </div>
      <div className="sidebar-footer"><span><i /> SQLite connected</span><button className="icon-btn" aria-label="Sign out" onClick={() => void run(async () => {
        await api("session", "DELETE"); setSignedIn(false); setData(undefined); setNotice("");
      })}><LogOut size={16} /></button></div>
    </aside>
    <div className="main-column">
      <header className="mobile-header"><button className="icon-btn" onClick={() => setMobile(true)} aria-label="Open menu"><Menu size={20} /></button><Brand /></header>
      {survey && <header className="topbar">
        {form || draft || tab === "generate" ? <>
          <button className="link back-link" onClick={() => selectSurvey(surveyId)}>← {survey.name}</button>
          <div className="section-head top-head"><div><span className="pill">Form Workspace</span><h1>{draft?.title || form?.title || "Generate Form with AI"}</h1><p className="muted">{draft?.description || form?.description || "Create a form from a prompt or image."}</p></div>
            {form && !draft && <div className="actions form-header-actions"><Button onClick={() => void run(() => share(form))} title="Share form link"><Share2 size={15} /> Share</Button><Button onClick={() => void run(() => copy(form))} title="Copy form link"><Copy size={15} /> Copy link</Button><a className="btn btn-secondary" href={`/form/${form.surveyId}/${form.id}`} target="_blank" rel="noreferrer" title="Open form in a new tab"><ExternalLink size={15} /> Open</a><Button onClick={() => setPdf(form)}><FileDown size={15} /> PDF</Button></div>}</div>
          {form && !draft && <nav className="tabs">
            {([["responses", "Responses"], ["builder", "Form Builder"], ["report", "AI Report"]] as const).map(([key, label]) =>
              <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}
          </nav>}
        </> : <>
          <div className="section-head top-head"><div><span className="pill"><FileSpreadsheet size={12} /> Survey Workspace</span><h1>{survey.name}</h1>
            <p className="muted">{survey.description || "Organize forms and generate consolidated executive intelligence."}</p></div>
            <div className="actions"><Button onClick={() => surveyModal(survey)}>Edit Survey</Button><Button variant="primary" onClick={() => { setFormId(""); setTab("generate"); }}><Sparkles size={16} /> Generate Form with AI</Button></div></div>
          <nav className="tabs"><button className={tab === "forms" ? "active" : ""} onClick={() => setTab("forms")}><FileSpreadsheet size={16} /> Forms <span className="badge">{forms.length}</span></button>
            <button className={tab === "report" ? "active" : ""} onClick={() => setTab("report")}><FileBarChart size={16} /> Survey AI Report <span className="pill">{count} total resp</span></button></nav>
        </>}
      </header>}
      <main className="content"><div className="content-inner">
        {notice && <div className="notice" role="status">{notice}<button className="icon-btn" onClick={() => setNotice("")} aria-label="Dismiss"><X size={16} /></button></div>}
        {!data ? <p>Loading workspace…</p> : !survey ? <div className="panel empty"><div className="empty-icon"><FolderPlus /></div><h2>No surveys yet</h2><Button variant="primary" onClick={() => surveyModal()}>New Survey</Button></div>
          : tab === "generate" ? <div className="panel stack"><span className="eyebrow">AI Form Generator</span><h2>Describe your form</h2>
            <label className="field-label">Form requirements<textarea rows={6} value={prompt} placeholder="Describe the audience, purpose and questions…" onChange={e => setPrompt(e.target.value)} /></label>
            <div className={`dropzone ${drag ? "selected" : ""}`} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); loadImage(e.dataTransfer.files[0]); }}>
              <label>Upload or drop a form image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => loadImage(e.target.files?.[0])} /></label>
              {image && <><img src={image} alt="Attached form" /><Button onClick={() => setImage("")}>Remove image</Button></>}
            </div>
            <div className="actions"><Button onClick={() => selectSurvey(surveyId)}>Cancel</Button><Button variant="primary" disabled={busy || (!prompt.trim() && !image)} onClick={() => void run(generate)}><Sparkles size={16} /> {busy ? "Generating…" : "Generate Draft"}</Button>
              <Button onClick={blank}>Build manually</Button></div></div>
          : tab === "builder" && (draft || form) ? <FormEditor key={draft?.id || form?.id || "draft"} initial={(draft || form)!} busy={busy} onSave={f => void run(() => save(f))} />
          : tab === "responses" && form ? <ResponseTable key={form.id} form={form} onAction={work => void run(work)} refresh={() => void refresh()} />
          : tab === "report" ? <ReportView report={data.reports[form ? `form_${form.id}` : `survey_${surveyId}`]} count={form ? data.counts[form.id] || 0 : count} generate={generateReport} busy={busy} />
          : <div className="stack">
            <div className="kpi-grid">
              {[["Active Forms", forms.length, "Independent shareable questionnaires", FileSpreadsheet], ["Collected Responses", count, "Responses across this survey", CheckCircle2],
                ["Saved AI Reports", Object.values(data.reports).filter(r => r.surveyId === surveyId).length, "Form and consolidated executive briefs", Sparkles]].map(([label, value, caption, Icon], i) => {
                const Symbol = Icon as typeof Sparkles;
                return <div className="panel kpi" key={String(label)}><div className="section-head"><span className="field-label">{String(label)}</span><span className={`kpi-icon tone-${i}`}><Symbol size={18} /></span></div>
                  <strong>{String(value)}</strong><p className="muted">{String(caption)}</p></div>;
              })}
            </div>
            {forms.length ? <div className="cards-grid">{forms.map(f => <article className="panel form-card" key={f.id}>
              <div className="section-head"><div className="actions"><span className="badge">{f.fields.length} fields</span><span className="badge green-badge">{data.counts[f.id] || 0} responses</span>
                {data.reports[`form_${f.id}`] && <span className="badge">AI Report Ready</span>}</div>
                <button className="icon-btn" aria-label="Delete form" onClick={() => askDelete("forms", f.id)}><Trash2 size={16} /></button></div>
              <button className="card-title" onClick={() => selectForm(f)}>{f.title}</button><p className="muted">{f.description || "No description provided."}</p>
              <div className="card-footer"><div className="actions"><Button variant="primary" onClick={() => selectForm(f)}><Table2 size={15} /> Table</Button>
                <Button variant="accent" onClick={() => selectForm(f, "report")}><Sparkles size={15} /> AI Report</Button></div>
                <div className="actions"><Button onClick={() => setPdf(f)}><FileDown size={15} /> PDF</Button>
                  <Button onClick={() => void run(() => copy(f))}><Copy size={14} /> Copy Link</Button>
                  <a className="btn btn-accent" href={`/form/${f.surveyId}/${f.id}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a></div></div>
            </article>)}</div> : <div className="panel empty"><div className="empty-icon"><Sparkles size={24} /></div><h2>No forms in this survey yet</h2>
              <p className="muted">Describe a form or upload an image to generate a questionnaire.</p>
              <div className="actions"><Button variant="primary" onClick={() => setTab("generate")}><Sparkles size={16} /> Generate Form with AI</Button><Button onClick={blank}><Plus size={16} /> Build manually</Button></div></div>}
            {forms.length > 0 && <Button onClick={blank}><Plus size={16} /> Build form manually</Button>}
          </div>}
      </div></main>
    </div>
    {modal === "survey" && <Modal title={editing ? "Edit Survey" : "New Survey"} onClose={() => setModal(null)}>
      <form className="stack" onSubmit={e => { e.preventDefault(); void run(async () => {
        const result = await api<{ id: string }>(editing ? `surveys/${editing.id}` : "surveys", editing ? "PUT" : "POST", { name, description });
        await refresh(); selectSurvey(result.id); setModal(null);
      }); }}>
        <label className="field-label">Survey name<input required value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="field-label">Description<textarea value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="actions"><Button type="submit" variant="primary" disabled={busy}>Save Survey</Button>
          {editing && <Button type="button" variant="danger" onClick={() => askDelete("surveys", editing.id)}>Delete Survey</Button>}</div>
      </form></Modal>}
    {modal === "delete" && deleteTarget && <Modal title="Confirm deletion" onClose={() => setModal(null)}>
      <p>Delete this {deleteTarget.kind === "surveys" ? "survey and all its forms" : "form"} and its responses and reports? This cannot be undone.</p>
      <div className="actions"><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void run(async () => {
        await api(`${deleteTarget.kind}/${deleteTarget.id}`, "DELETE"); await refresh(); setFormId(""); setTab("forms"); setModal(null);
      })}>Delete</Button></div></Modal>}
    <button className="documents-shortcut" aria-label="Open documents" title="Documents" onClick={() => setDocumentsOpen(true)}><Files size={19} /></button>
    {documentsOpen && <DocumentSidebar close={() => setDocumentsOpen(false)} />}
    {pdf && <PdfStudio form={pdf} onClose={() => setPdf(undefined)} />}
  </div>;
}
function Brand() {
  return <span className="brand"><span className="brand-icon"><BarChart3 size={21} /></span><span><strong>See Through</strong><small>Enterprise Analytics</small></span></span>;
}
