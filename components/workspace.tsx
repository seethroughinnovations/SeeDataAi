"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChartColumn, ClipboardList, FileText, FolderClosed, ImagePlus, Lock, Paperclip, Search, SquarePen, Copy, ExternalLink, FileDown, FileSpreadsheet, FolderPlus, LogOut, Menu, Plus, Share2, Table2, Trash2, Upload, X } from "lucide-react";
import { api } from "../lib/api";
import type { DataSource, Form, InferentialBrief, ReportType, Survey, Workspace } from "../lib/types";
import { reportScopePrefix } from "../lib/reports";
import { publicFormPath, publicFormUrl, parseWorkspacePath, workspacePath, type WorkspaceHub as Hub, type WorkspaceTab as Tab } from "../lib/routes";
import { AiBadge, AiIcon, Button, IconBtn, Modal, Tip, toast } from "./ui";
import { FormEditor, newField } from "./editor";
import { PdfStudio } from "./pdf-studio";
import { DataSourceTable, ReportView, ResponseTable } from "./analytics";
import { LinkTrackingDashboardView } from "./link-tracking";
import { DocumentsPage } from "./documents-page";
import { LoginLoading, LoginPage } from "./login-page";
import { ImportCsvModal } from "./csv-import";
import { surveyImportSampleCsv } from "../lib/csv";
export function WorkspaceApp() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<Workspace>();
  const [hub, setHub] = useState<Hub>("surveys");
  const [surveyId, setSurveyId] = useState("");
  const [formId, setFormId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [tab, setTab] = useState<Tab>("forms");
  const [draft, setDraft] = useState<Form>();
  const [modal, setModal] = useState<"survey" | "delete" | null>(null);
  const [editing, setEditing] = useState<Survey>();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "surveys" | "forms" | "data-sources"; id: string }>();
  const [importMode, setImportMode] = useState<"form" | "data">("form");
  const [pdf, setPdf] = useState<Form>();
  const [mobile, setMobile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [image, setImage] = useState("");
  const [imageName, setImageName] = useState("");
  const attachInput = useRef<HTMLInputElement>(null);

  const firstRoute=useRef(true);
  const searchBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey ||
          !searchBox.current || document.querySelector('[role="dialog"]') ||
          (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) return;
      if (tab === "builder" || hub === "documents") return;
      event.preventDefault();
      requestAnimationFrame(() => searchBox.current?.focus());
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, [tab, hub]);
  const [surveySearch,setSurveySearch]=useState("");
  const [query,setQuery]=useState("");
  const [published,setPublished]=useState(false);
  const [conflict,setConflict]=useState<Form>();
  function canLeave(){
    return !document.querySelector('[data-dirty="true"]') || confirm("Discard unsaved changes?");
  }
  useEffect(()=>{
    if(!data) return;
    function restore(){
      if(!canLeave()){history.pushState({workspace:true},"",path);return;}
      const parsed = parseWorkspacePath(location.pathname);
      if(parsed.hub==="documents"){
        setHub("documents");setSurveyId("");setFormId("");setSourceId("");setDraft(undefined);setTab("forms");
        return;
      }
      if(parsed.hub==="surveys" || !parsed.surveyId){
        setHub("surveys");setSurveyId("");setFormId("");setSourceId("");setDraft(undefined);setTab("forms");
        return;
      }
      const selected=data?.surveys.find(s=>s.id===parsed.surveyId);
      if(!selected){
        setHub("surveys");setSurveyId("");setFormId("");setSourceId("");setDraft(undefined);setTab("forms");
        return;
      }
      const found=parsed.formId
        ? data?.forms.find(f=>f.surveyId===selected.id && f.id===parsed.formId)
        : undefined;
      const foundSource=!found && parsed.sourceId
        ? (data?.dataSources || []).find(s=>s.surveyId===selected.id && s.id===parsed.sourceId)
        : undefined;
      setHub("workspace");setSurveyId(selected.id);setFormId(found?.id||"");setSourceId(foundSource?.id||"");setDraft(undefined);
      setTab(found
        ? (parsed.tab==="builder"||parsed.tab==="report"?parsed.tab:"responses")
        : foundSource ? (parsed.tab==="report"?"report":"data")
        : (parsed.tab==="generate"||parsed.tab==="forms"||parsed.tab==="data"? (parsed.tab==="forms"?"data":parsed.tab):"dashboard"));
    }
    const path=workspacePath(hub,surveyId,formId,tab,sourceId);
    const initialRoute=firstRoute.current;
    firstRoute.current=false;
    if(initialRoute && !draft){
      // Prefer pathname; migrate leftover hash deep-links (`#/surveys/...`) once.
      const fromHash = location.hash.startsWith("#/") ? parseWorkspacePath(location.hash) : null;
      const parsed = fromHash || parseWorkspacePath(location.pathname);
      const canonical = workspacePath(parsed.hub, parsed.surveyId, parsed.formId, parsed.tab, parsed.sourceId);
      if (canonical !== location.pathname || location.hash) {
        history.replaceState({workspace:true},"",canonical);
      } else {
        history.replaceState({workspace:true},"",location.pathname);
      }
      restore();
    } else if(path!==location.pathname){
      if(!history.state?.workspace)history.replaceState({workspace:true},"",path);
      else history.pushState({workspace:true},"",path);
    }
    window.addEventListener("popstate",restore);
    return ()=>window.removeEventListener("popstate",restore);
  },[data,hub,surveyId,formId,sourceId,tab,draft]);
  useEffect(()=>{setQuery("");document.querySelector(".content")?.scrollTo(0,0)},[hub,surveyId,tab]);
  useEffect(() => {
    if (hub === "workspace" && tab === "report" && !formId && !sourceId && !draft) setTab("dashboard");
  }, [hub, tab, formId, sourceId, draft]);
  const refresh = useCallback(async () => {
    const next = await api<Workspace>("workspace");
    setData(next);
    setSurveyId(old => {
      if (old && !next.surveys.some(s => s.id === old)) {
        queueMicrotask(() => setHub(current => current === "workspace" ? "surveys" : current));
        return "";
      }
      return old || "";
    });
    setSourceId(old => old && (next.dataSources || []).some(s => s.id === old) ? old : "");
  }, []);
  useEffect(() => {
    const legacyForm = window.location.hash.match(/^#\/form\/([^/]+)\/([^/]+)/);
    if (legacyForm) { window.location.replace(publicFormPath(legacyForm[1], legacyForm[2])); return; }
    api<{ authenticated: boolean }>("session").then(async result => {
      setSignedIn(result.authenticated);
      if (result.authenticated) await refresh();
    }).catch(e => { toast((e as Error).message, { type: "error" }); setSignedIn(false); });
  }, [refresh]);
  async function run(work: () => Promise<void>) {
    setBusy(true); setLoginError("");
    try { await work(); } catch (e) {
      const message = (e as Error).message;
      if (!signedIn) setLoginError(message);
      else toast(message, { type: "error" });
    }
    finally { setBusy(false); }
  }
  const survey = data?.surveys.find(s => s.id === surveyId);
  const form = data?.forms.find(f => f.id === formId);
  const source = (data?.dataSources || []).find(s => s.id === sourceId);
  const forms = data?.forms.filter(f => f.surveyId === surveyId) || [];
  const recentItems = [
    ...(data?.forms || []).map(item => ({ kind: "form" as const, item })),
    ...(data?.dataSources || []).map(item => ({ kind: "source" as const, item })),
  ]
    .sort((a, b) => b.item.createdAt.localeCompare(a.item.createdAt) || a.item.title.localeCompare(b.item.title))
    .slice(0, 8);
  const sources = (data?.dataSources || []).filter(s => s.surveyId === surveyId);
  const surveyTabs = (
    <nav className="tabs">
      {!forms.length && <button className={tab === "data" || tab === "forms" ? "active" : ""} onClick={() => { setSourceId(""); setFormId(""); setDraft(undefined); setTab("data"); }}><FileSpreadsheet size={16} /> Data <span className="badge badge-forms">{forms.length + sources.length}</span></button>}
      <button className={tab === "dashboard" ? "active" : ""} onClick={() => { if (!canLeave()) return; setSourceId(""); setFormId(""); setDraft(undefined); setTab("dashboard"); }}><ChartColumn size={16} /> Dashboard{!forms.length && <Lock size={13} aria-hidden="true" />}</button>
      {!!forms.length && <button className={tab === "data" || tab === "forms" ? "active" : ""} onClick={() => { if (!canLeave()) return; setSourceId(""); setFormId(""); setDraft(undefined); setTab("data"); }}><FileSpreadsheet size={16} /> Data <span className="badge badge-forms">{forms.length + sources.length}</span></button>}
    </nav>
  );
  const filteredSurveys = data?.surveys.filter(s => {
    const q = surveySearch.trim().toLowerCase();
    if (!q) return true;
    return (s.name + " " + s.description).toLowerCase().includes(q);
  }) || [];
  const matches=(item:{ title: string; description: string })=>(item.title+" "+item.description).toLowerCase().includes(query.trim().toLowerCase());
  function openSurveys() {
    if (!canLeave()) return;
    setHub("surveys"); setSurveyId(""); setFormId(""); setSourceId(""); setDraft(undefined); setTab("forms"); setMobile(false);
  }
  function openDocuments() {
    if (!canLeave()) return;
    setHub("documents"); setSurveyId(""); setFormId(""); setSourceId(""); setDraft(undefined); setTab("forms"); setMobile(false);
  }
  function selectSurvey(id: string, nextTab?: Tab) {
    if (!canLeave()) return;
    const hasForms = !!data?.forms.some(f => f.surveyId === id);
    setHub("workspace"); setSurveyId(id); setFormId(""); setSourceId(""); setDraft(undefined); setTab(nextTab || (hasForms ? "dashboard" : "data")); setMobile(false);
  }
  function selectForm(f: Form, target: Tab = "responses") { setFormId(f.id); setSourceId(""); setDraft(undefined); setTab(target); }
  function openRecentForm(f: Form) {
    if (!canLeave()) return;
    setHub("workspace"); setSurveyId(f.surveyId); setFormId(f.id); setSourceId(""); setDraft(undefined); setTab("responses"); setMobile(false);
  }
  function selectSource(next: DataSource) { setFormId(""); setSourceId(next.id); setDraft(undefined); setTab("data"); }
  function openRecentSource(next: DataSource) {
    if (!canLeave()) return;
    setHub("workspace"); setSurveyId(next.surveyId); setFormId(""); setSourceId(next.id); setDraft(undefined); setTab("data"); setMobile(false);
  }
  function surveyModal(s?: Survey) {
    setEditing(s); setName(s?.name || ""); setDescription(s?.description || ""); setModal("survey");
  }
  function blank() {
    setDraft({ id: "", surveyId, title: "Untitled Form", description: "", fields: [newField()], createdAt: "", version: 0 });
    setFormId(""); setSourceId(""); setTab("builder");
  }
  async function save(formToSave: Form) {
    try {
    const result = await api<{ id: string }>(formToSave.version ? `forms/${formToSave.id}` : "forms", formToSave.version ? "PUT" : "POST", formToSave);
    await refresh(); setDraft(undefined); setFormId(result.id); setSourceId(""); setTab("responses"); toast("Form saved."); setPublished(!formToSave.version);
    } catch(e){
      if((e as Error).message.includes("form changed")){
        setConflict((await api<Workspace>("workspace")).forms.find(f=>f.id===formToSave.id));
      }
      throw e;
    }
  }
  async function generate() {
    const result = await api<Pick<Form, "title" | "description" | "fields">>("ai/form", "POST", { prompt, image: image || undefined });
    setDraft({ ...result, id: "", surveyId, createdAt: "", version: 0 }); setFormId(""); setSourceId(""); setTab("builder");
  }
  function loadImage(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast("Choose a PNG, JPEG or WebP image under 5 MB.", { type: "error" }); return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImage(String(reader.result));
      setImageName(file.name);
    };
    reader.readAsDataURL(file);
  }
  function clearImage() {
    setImage("");
    setImageName("");
    if (attachInput.current) attachInput.current.value = "";
  }
  function askDelete(kind: "surveys" | "forms" | "data-sources", id: string) { setDeleteTarget({ kind, id }); setModal("delete"); }
  async function copy(f: Form) {
    await navigator.clipboard.writeText(publicFormUrl(window.location.origin, f.surveyId, f.id));
    toast("Form link copied.");
  }
  async function share(f: Form) {
    const url = publicFormUrl(window.location.origin, f.surveyId, f.id);
    if (!navigator.share) { await copy(f); return; }
    try { await navigator.share({ title: f.title, url }); }
    catch (error) { if (error instanceof Error && error.name === "AbortError") return; throw error; }
  }
  function generateReport(reportType: ReportType, inferentialBrief?: InferentialBrief) {
    if (!formId && !sourceId) return;
    void run(async () => {
      await api("ai/report", "POST", { surveyId, formId: formId || null, sourceId: sourceId || null, reportType, inferentialBrief });
      await refresh();
      toast("Report generated and saved. Switch types to preview others.");
    });
  }
  async function importSurveyCsv(file: File) {
    if (!surveyId) throw new Error("Open a survey before importing a CSV.");
    setImportBusy(true);
    try {
      const csv = await file.text();
      const title = file.name.replace(/\.csv$/i, "").trim().slice(0, 200) || (importMode === "data" ? "Imported data" : "Imported form");
      const result = await api<{ id: string; responseCount?: number; rowCount?: number; kind?: "form" | "data" }>(`surveys/${surveyId}/import`, "POST", { csv, title, mode: importMode });
      await refresh();
      setImportOpen(false);
      setDraft(undefined);
      if (result.kind === "data" || importMode === "data") {
        setFormId("");
        setSourceId(result.id);
        setTab("data");
        toast(`Imported ${result.rowCount || 0} row${result.rowCount === 1 ? "" : "s"} into a data table.`);
      } else {
        setSourceId("");
        setFormId(result.id);
        setTab(result.responseCount ? "responses" : "builder");
        toast(result.responseCount ? `Imported ${result.responseCount} response${result.responseCount === 1 ? "" : "s"}.` : "Form created from CSV.");
      }
    } finally {
      setImportBusy(false);
    }
  }
  if (signedIn === null) return <LoginLoading />;
  if (!signedIn) return (
    <LoginPage
      password={password}
      onPasswordChange={setPassword}
      error={loginError}
      busy={busy}
      onSubmit={() => void run(async () => {
        await api("session", "POST", { password });
        setSignedIn(true);
        await refresh();
        setPassword("");
        setLoginError("");
      })}
    />
  );
  return <div className={tab==="builder" && hub==="workspace"?"shell building":"shell"}>
    {mobile && <button className="sidebar-backdrop" aria-label="Close menu" onClick={() => setMobile(false)} />}
    <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
      <div className="brand-row"><button onClick={openSurveys}><Brand /></button><IconBtn className="mobile-only" tip="Close menu" onClick={() => setMobile(false)}><X size={18} /></IconBtn></div>
      <div className="sidebar-cta">
        <button className="btn btn-primary sidebar-primary" onClick={() => { setMobile(false); surveyModal(); }}>
          <Plus size={16} /><span>New survey</span>
        </button>
      </div>
      <nav className="sidebar-list sidebar-nav" aria-label="Workspace">
        <button className="survey-link" aria-current={hub === "surveys" || hub === "workspace" ? "true" : undefined} onClick={openSurveys}>
          <ClipboardList /><span>Surveys</span>
        </button>
        <button className="survey-link" aria-current={hub === "documents" ? "true" : undefined} onClick={openDocuments}>
          <FolderClosed /><span>Documents</span>
        </button>
      </nav>
      <div className="sidebar-recents">
        <section className="sidebar-recent" aria-labelledby="sidebar-recent-data-heading">
          <p id="sidebar-recent-data-heading" className="sidebar-recent-heading">Recent data</p>
          <nav className="sidebar-recent-list" aria-label="Recent data">
            {recentItems.length ? recentItems.map(({ kind, item }) => (
              <Tip key={`${kind}-${item.id}`} label={item.title} side="right">
                <button
                  type="button"
                  className="survey-link sidebar-recent-link"
                  aria-current={(kind === "form" ? formId === item.id : sourceId === item.id) ? "true" : undefined}
                  onClick={() => kind === "form" ? openRecentForm(item) : openRecentSource(item)}
                >
                  {kind === "form" ? <FileText /> : <FileSpreadsheet />}
                  <span className="sidebar-recent-title">{item.title}</span>
                </button>
              </Tip>
            )) : <p>No data yet.</p>}
          </nav>
        </section>
      </div>
      <div className="sidebar-footer"><button className="survey-link" onClick={() => void run(async () => {
        if(!canLeave())return;setDraft(undefined);setFormId("");setSourceId("");setTab("forms");setSurveyId("");setHub("surveys");await api("session", "DELETE"); setSignedIn(false); setData(undefined);
      })}><LogOut /><span>Sign out</span></button></div>
    </aside>
    <div className="main-column">
      <header className="mobile-header"><IconBtn tip="Open menu" onClick={() => setMobile(true)}><Menu size={20} /></IconBtn><Brand /></header>
      {hub === "surveys" && <header className="topbar topbar-hub">
        <div className="section-head top-head">
          <div className="top-head-copy">
            <h1>Surveys</h1>
            <p className="muted">Open a survey to manage forms and data.</p>
          </div>
          <div className="actions">
            <Button variant="primary" onClick={() => surveyModal()}><Plus size={16} /> New survey</Button>
          </div>
        </div>
      </header>}
      {hub === "workspace" && survey && <header className={`topbar${tab === "generate" ? " topbar-create" : ""}`}>
        {tab === "generate" ? <>
          <nav className="page-crumbs" aria-label="Breadcrumb">
            <button type="button" className="crumb-back" disabled={busy} onClick={() => selectSurvey(surveyId)} aria-label={`Back to ${survey.name}`}>
              <ArrowLeft size={16} />
            </button>
            <ol className="crumb-list">
              <li><button type="button" className="crumb-link" onClick={openSurveys}>Surveys</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li><button type="button" className="crumb-link" disabled={busy} onClick={() => selectSurvey(surveyId)}>{survey.name}</button></li>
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
              <Button onClick={() => { setImportMode("form"); setImportOpen(true); }}><Upload size={16} /> Import CSV</Button>
              <Button onClick={blank}><Plus size={16} /> Start blank</Button>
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
                if (form && !draft && tab !== "responses") setTab("responses");
                else selectSurvey(surveyId);
              }}
              aria-label={form && !draft && tab !== "responses" ? `Back to ${form.title} responses` : `Back to ${survey.name}`}
            >
              <ArrowLeft size={16} />
            </button>
            <ol className="crumb-list">
              <li><button type="button" className="crumb-link" onClick={openSurveys}>Surveys</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li><button type="button" className="crumb-link" disabled={busy} onClick={() => selectSurvey(surveyId)}>{survey.name}</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li>
                {form && !draft && tab !== "responses" ? (
                  <button
                    type="button"
                    className="crumb-link"
                    disabled={busy}
                    onClick={() => { if (canLeave()) setTab("responses"); }}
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
            {form && !draft && <div className="actions form-header-actions"><Button className="btn-copy" onClick={() => void run(() => share(form))} title="Share form link"><Share2 size={15} /> Share</Button><Button className="btn-copy" onClick={() => void run(() => copy(form))} title="Copy form link"><Copy size={15} /> Copy link</Button><a className="btn btn-copy" href={publicFormPath(form.surveyId, form.id)} target="_blank" rel="noreferrer" title="Open form in a new tab"><ExternalLink size={15} /> Open</a><Button className="btn-export" onClick={() => setPdf(form)}><FileDown size={15} /> PDF</Button></div>}</div>
          <nav className="tabs">
            {([["responses", "Responses", false], ["builder", "Form Builder", true], ["report", "AI Report", true]] as const).map(([key, label, ai]) =>
              <button key={key} className={tab === key ? "active" : ""} onClick={() => {if(tab!==key && canLeave()) setTab(key)}} disabled={!!draft && key !== "builder"}>{label}{ai && <AiBadge />}</button>)}
          </nav>
        </> : source ? <>
          <nav className="page-crumbs" aria-label="Breadcrumb">
            <button type="button" className="crumb-back" disabled={busy} onClick={() => selectSurvey(surveyId, "data")} aria-label={`Back to ${survey.name} data`}>
              <ArrowLeft size={16} />
            </button>
            <ol className="crumb-list">
              <li><button type="button" className="crumb-link" onClick={openSurveys}>Surveys</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li><button type="button" className="crumb-link" disabled={busy} onClick={() => selectSurvey(surveyId, "data")}>{survey.name}</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li><span className="crumb-current" aria-current="page">{source.title}</span></li>
            </ol>
          </nav>
          <div className="section-head top-head"><div className="top-head-copy"><span className="pill">Data table</span><h1 title={source.title}>{source.title}</h1><p className="muted" title={source.description || "Imported CSV data for this survey."}>{source.description || "Imported CSV data for this survey."}</p></div></div>
          <nav className="tabs">
            <button className={tab !== "report" ? "active" : ""} onClick={() => { if (canLeave()) setTab("data"); }}><FileSpreadsheet size={16} /> Data</button>
            <button className={tab === "report" ? "active" : ""} onClick={() => { if (canLeave()) setTab("report"); }}>AI Report <AiBadge /></button>
          </nav>
        </> : <>
          <nav className="page-crumbs" aria-label="Breadcrumb">
            <button type="button" className="crumb-back" onClick={openSurveys} aria-label="Back to all surveys">
              <ArrowLeft size={16} />
            </button>
            <ol className="crumb-list">
              <li><button type="button" className="crumb-link" onClick={openSurveys}>Surveys</button></li>
              <li aria-hidden="true" className="crumb-sep">/</li>
              <li><span className="crumb-current" aria-current="page">{survey.name}</span></li>
            </ol>
          </nav>
          <div className="section-head top-head"><div className="top-head-copy"><span className="pill"><FileSpreadsheet size={12} /> Survey Workspace</span><h1 title={survey.name}>{survey.name}</h1>
            <p className="muted" title={survey.description || "Create forms, import CSV data, and review responses together."}>{survey.description || "Create forms, import CSV data, and review responses together."}</p></div>
            <div className="actions"><Button className="btn-edit" onClick={() => surveyModal(survey)}><SquarePen />Edit survey</Button><Button className="btn-export" onClick={() => { setImportMode("form"); setImportOpen(true); }}><Upload size={16} /> Import CSV</Button><Button variant="primary" onClick={() => { setFormId(""); setSourceId(""); setTab("generate"); }}><Plus size={16} /> Create form <AiBadge /></Button></div></div>
          {surveyTabs}
        </>}
      </header>}
      {hub === "documents" ? <DocumentsPage /> : <main className="content"><div className="content-inner">
        {!data ? <p>Loading workspace…</p>
          : hub === "surveys" ? <div className="stack page-stack">
            {!!data.surveys.length && <label className="page-search">
              <Search size={16} aria-hidden="true" />
              <input ref={searchBox} type="search" aria-label="Search surveys" aria-keyshortcuts="/"
                placeholder="Search surveys" value={surveySearch} onChange={e => setSurveySearch(e.target.value)} />
              {!surveySearch && <kbd>/</kbd>}
            </label>}
            {!data.surveys.length ? (
              <div className="panel empty"><div className="empty-icon"><FolderPlus /></div><h2>Create your first survey</h2><p>A survey groups related forms and their responses.</p><Button variant="primary" onClick={() => surveyModal()}>New Survey</Button></div>
            ) : !filteredSurveys.length ? (
              <p>No matching surveys. <button className="link" onClick={() => setSurveySearch("")}>Clear search</button></p>
            ) : (
              <div className="cards-grid">
                {filteredSurveys.map(s => {
                  const surveyForms = data.forms.filter(f => f.surveyId === s.id);
                  const surveySources = (data.dataSources || []).filter(item => item.surveyId === s.id);
                  const responses = surveyForms.reduce((n, f) => n + (data.counts[f.id] || 0), 0) + surveySources.reduce((n, item) => n + (data.sourceCounts?.[item.id] || 0), 0);
                  return (
                    <article className="panel resource-card survey-card" key={s.id}>
                      <div className="card-meta">
                        <span className="badge badge-forms">{surveyForms.length} {surveyForms.length === 1 ? "form" : "forms"}</span>
                        {!!surveySources.length && <span className="badge badge-data">{surveySources.length} {surveySources.length === 1 ? "table" : "tables"}</span>}
                        <span className="badge badge-responses">{responses} {responses === 1 ? "row" : "rows"}</span>
                        <div className="card-icon-actions">
                          <IconBtn className="card-icon-btn card-icon-edit" tip="Edit survey" onClick={() => surveyModal(s)}>
                            <SquarePen size={15} />
                          </IconBtn>
                          <IconBtn className="card-icon-btn card-icon-danger" tip="Delete survey" onClick={() => askDelete("surveys", s.id)}>
                            <Trash2 size={15} />
                          </IconBtn>
                        </div>
                      </div>
                      <button className="card-title" onClick={() => selectSurvey(s.id)}>{s.name}</button>
                      <p className="muted card-desc">{s.description || "No description provided."}</p>
                      <div className="card-footer">
                        <Button variant="primary" onClick={() => selectSurvey(s.id)}>Open survey</Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          : !survey ? <div className="panel empty"><div className="empty-icon"><FolderPlus /></div><h2>Create your first survey</h2><p>A survey groups related forms and their responses.</p><Button variant="primary" onClick={() => surveyModal()}>New Survey</Button></div>
          : tab === "generate" ? <div className="create-form-ai">
            <div className="create-form-hero">
              <h2>Prompt your form into shape</h2>
              <p className="muted">Describe the audience and questions, or attach a form image — then generate a draft.</p>
            </div>
            <div
              className="ai-composer"
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); loadImage(e.dataTransfer.files[0]); }}
            >
              {(image || imageName) && (
                <div className="ai-composer-files">
                  <span className="ai-file-chip">
                    <ImagePlus size={14} />
                    <span>{imageName || "1 image"}</span>
                    <button type="button" className="ai-file-remove" aria-label="Remove attachment" onClick={clearImage}><X size={12} /></button>
                  </span>
                </div>
              )}
              <textarea
                className="ai-composer-input"
                rows={4}
                value={prompt}
                placeholder="Describe the audience, purpose and questions…"
                onChange={e => setPrompt(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (!busy && (prompt.trim() || image)) void run(generate);
                  }
                }}
              />
              <div className="ai-composer-bar">
                <div className="ai-composer-tools">
                  <Tip label="Attach form image">
                    <button type="button" className="ai-tool-btn" aria-label="Attach form image" disabled={busy} onClick={() => attachInput.current?.click()}>
                      <Paperclip size={18} />
                    </button>
                  </Tip>
                  <input
                    ref={attachInput}
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={e => loadImage(e.target.files?.[0])}
                  />
                </div>
                <Tip label={busy ? "Generating…" : "Generate draft"}>
                  <button
                    type="button"
                    className="ai-send-btn"
                    aria-label="Generate draft"
                    disabled={busy || (!prompt.trim() && !image)}
                    onClick={() => void run(generate)}
                  >
                    <ArrowRight size={18} />
                  </button>
                </Tip>
              </div>
            </div>
          </div>
          : tab === "builder" && (draft || form) ? <FormEditor key={draft?.id || form?.id || "draft"} initial={(draft || form)!} busy={busy} onSave={f => void run(() => save(f))} />
          : tab === "responses" && form ? <ResponseTable key={form.id} form={form} onAction={work => void run(work)} refresh={() => void refresh()} />
          : source && tab === "report" ? <ReportView key={reportScopePrefix(null, surveyId, source.id)} reports={data.reports} scopePrefix={reportScopePrefix(null, surveyId, source.id)} count={data.sourceCounts?.[source.id] || 0} generate={generateReport} busy={busy} surveyId={surveyId} formId={null} sourceId={source.id} />
          : source ? <DataSourceTable key={source.id} source={source} refresh={() => void refresh()} />
          : tab === "dashboard" ? (
            forms.length ? <LinkTrackingDashboardView surveyId={surveyId} forms={forms} /> : (
              <div className="dashboard-lock">
                <div className="dashboard-lock-preview" aria-hidden="true">
                  <LinkTrackingDashboardView surveyId={surveyId} forms={forms} />
                </div>
                <div className="dashboard-lock-overlay" role="status">
                  <div className="panel dashboard-lock-card">
                    <Lock size={22} />
                    <h2>Dashboard locked</h2>
                    <p>This survey does not have forms. Dashboard unlocks when at least one form is available.</p>
                    <Button variant="primary" onClick={() => { setSourceId(""); setTab("data"); }}>Go to Data</Button>
                  </div>
                </div>
              </div>
            )
          )
          : tab === "report" && form ? <ReportView key={reportScopePrefix(form.id, surveyId)} reports={data.reports} scopePrefix={reportScopePrefix(form.id, surveyId)} count={data.counts[form.id] || 0} generate={generateReport} busy={busy} surveyId={surveyId} formId={form.id} />
          : <div className="stack">
            {!!(forms.length || sources.length) && <div className="section-head"><input className="form-search" type="search" aria-label="Search data" placeholder="Search forms and data" value={query} onChange={e=>setQuery(e.target.value)}/><div className="actions"><Button className="btn-export" onClick={() => { setImportMode("form"); setImportOpen(true); }}><Upload size={15} /> Import CSV</Button></div></div>}
            {!!(forms.length || sources.length) && !forms.some(matches) && !sources.some(matches) && <p>No matching forms or data tables. <button className="link" onClick={()=>setQuery("")}>Clear search</button></p>}
            {!!sources.filter(matches).length && <div className="cards-grid">{sources.filter(matches).map(item => {
              const rowCount = data.sourceCounts?.[item.id] || 0;
              return <article className="panel resource-card form-card" key={item.id}>
              <div className="card-meta">
                <span className="badge badge-data">Data</span>
                <span className="badge badge-responses">{rowCount} {rowCount === 1 ? "row" : "rows"}</span>
                <IconBtn className="card-icon-btn card-icon-danger" tip="Delete data table" onClick={() => askDelete("data-sources", item.id)}><Trash2 size={15} /></IconBtn>
              </div>
              <button className="card-title" onClick={() => selectSource(item)}>{item.title}</button>
              <p className="muted card-desc">{item.description || "Imported CSV data."}</p>
              <div className="card-footer">
                <div className="card-primary-actions">
                  <Button variant="primary" onClick={() => selectSource(item)}><Table2 size={15} /> Open table</Button>
                  <a className="btn btn-export" href={`/api/data-sources/${item.id}/csv`}><FileDown size={15} /> Export</a>
                </div>
                <div className="card-icon-actions">
                  <IconBtn className="card-icon-btn card-icon-ai" tip="AI report" onClick={() => { setFormId(""); setSourceId(item.id); setDraft(undefined); setTab("report"); }}><AiIcon size={15} /></IconBtn>
                </div>
              </div>
            </article>;
            })}</div>}
            {forms.length ? <div className="cards-grid">{forms.filter(matches).map(f => {
              const responseCount = data.counts[f.id] || 0;
              return <article className="panel resource-card form-card" key={f.id}>
              <div className="card-meta">
                <span className="badge badge-forms">Form</span>
                <span className="badge badge-responses">{responseCount} {responseCount === 1 ? "response" : "responses"}</span>
                <IconBtn className="card-icon-btn card-icon-danger" tip="Delete form" onClick={() => askDelete("forms", f.id)}><Trash2 size={15} /></IconBtn>
              </div>
              <button className="card-title" onClick={() => selectForm(f)}>{f.title}</button>
              <p className="muted card-desc">{f.description || "No description provided."}</p>
              <div className="card-footer">
                <div className="card-primary-actions">
                  <Button variant="primary" onClick={() => selectForm(f)}><Table2 size={15} /> Responses</Button>
                  <Button className="btn-edit" onClick={() => selectForm(f, "builder")}><SquarePen size={15} /> Edit</Button>
                </div>
                <div className="card-icon-actions">
                  <IconBtn className="card-icon-btn card-icon-copy" tip="Copy link" onClick={() => void run(() => copy(f))}><Copy size={15} /></IconBtn>
                  <IconBtn className="card-icon-btn card-icon-open" tip="Share form link" onClick={() => void run(() => share(f))}><Share2 size={15} /></IconBtn>
                </div>
              </div>
            </article>;
            })}</div> : !sources.length ? <div className="panel empty"><div className="empty-icon"><Plus size={24} /></div><h2>No data in this survey yet</h2>
              <p className="muted">Create a form, or import a CSV as a form or a standalone data table.</p>
              <div className="actions"><Button variant="primary" onClick={() => setTab("generate")}><Plus size={16} /> Create form <AiBadge /></Button><Button className="btn-export" onClick={() => { setImportMode("data"); setImportOpen(true); }}><Upload size={16} /> Import CSV</Button></div></div> : null}

          </div>}
      </div></main>}
    </div>
    {modal === "survey" && <Modal title={editing ? "Edit survey" : "New survey"} onClose={() => setModal(null)}>
      <form className="stack survey-form" onSubmit={e => { e.preventDefault(); void run(async () => {
        const result = await api<{ id: string }>(editing ? `surveys/${editing.id}` : "surveys", editing ? "PUT" : "POST", { name, description });
        await refresh(); selectSurvey(result.id, editing ? undefined : "data"); setModal(null);
      }); }}>
        <label className="field-label">Survey name<input data-initial-focus required value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="field-label">Description (optional)<textarea value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="actions survey-actions">
          {editing && <Button variant="danger" disabled={busy} onClick={() => askDelete("surveys", editing.id)}>Delete survey</Button>}
          <Button disabled={busy} onClick={() => setModal(null)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>{busy ? "Saving…" : editing ? "Save changes" : "Create survey"}</Button>
        </div>
      </form></Modal>}
    {modal === "delete" && deleteTarget && <Modal title="Confirm deletion" onClose={() => setModal(null)}>
      <p>Delete “{deleteTarget.kind==="forms"?data?.forms.find(f=>f.id===deleteTarget.id)?.title:deleteTarget.kind==="data-sources"?data?.dataSources.find(s=>s.id===deleteTarget.id)?.title:data?.surveys.find(s=>s.id===deleteTarget.id)?.name}” and remove this {deleteTarget.kind === "surveys" ? "survey and all its forms and data" : deleteTarget.kind === "data-sources" ? "data table and its rows and reports" : "form"}{deleteTarget.kind === "data-sources" || deleteTarget.kind === "surveys" ? "" : " and its responses and reports"}? This cannot be undone.</p>
      <div className="actions"><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void run(async () => {
        await api(`${deleteTarget.kind}/${deleteTarget.id}`, "DELETE");
        await refresh();
        if (deleteTarget.kind === "surveys") { setHub("surveys"); setSurveyId(""); setSourceId(""); setTab("dashboard"); }
        else if (deleteTarget.kind === "data-sources") { setSourceId(""); setTab("data"); }
        else { setFormId(""); setTab("data"); }
        setModal(null);
      })}>Delete</Button></div></Modal>}
    {published && form && <Modal title="Form published" onClose={()=>setPublished(false)}><p>{form.title} is ready to share.</p><div className="actions"><Button variant="primary" onClick={()=>void run(async()=>{await copy(form);setPublished(false)})}>Copy link</Button><a className="btn btn-copy" target="_blank" rel="noreferrer" href={publicFormPath(form.surveyId, form.id)}>Open form</a></div></Modal>}
    {conflict && <Modal title="The published form changed" onClose={()=>setConflict(undefined)}><p>Your edits are still open. Review the current version before reloading.</p><h3>{conflict.title}</h3>{conflict.fields.map(f=><p key={f.id}>{f.label} · {f.type}</p>)}<Button onClick={()=>setConflict(undefined)}>Keep editing</Button><Button onClick={()=>location.reload()}>Reload published version</Button></Modal>}
    {pdf && <PdfStudio form={pdf} onClose={() => setPdf(undefined)} />}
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
      onMode={id => setImportMode(id === "data" ? "data" : "form")}
      onClose={() => { if (!importBusy) setImportOpen(false); }}
      onImport={importSurveyCsv}
    />}
  </div>;
}
function Brand() {
  return <span className="brand"><span className="brand-icon"><img src="/icon-logo.png" alt="" width={26} height={26} /></span><strong>See Through</strong></span>;
}
