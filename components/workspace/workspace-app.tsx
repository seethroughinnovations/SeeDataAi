"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChartColumn, Copy, FileDown, FileSpreadsheet, FolderPlus, Lock, Menu, Plus, Search, Share2, SquarePen, Table2, Trash2, Upload } from "lucide-react";
import { api } from "@/lib/api";
import type { DataSource, Form, GeneralBrief, InferentialBrief, ReportType, Survey, Workspace } from "@/lib/types";
import { reportScopePrefix } from "@/lib/reports/keys";
import { publicFormPath, publicFormUrl, parseWorkspacePath, workspacePath, type WorkspaceHub as Hub, type WorkspaceTab as Tab } from "@/lib/routing/routes";
import { AiBadge, AiIcon, Button, IconBtn, toast } from "@/components/ui";
import { FormEditor, newField } from "@/components/forms/editor";
import { DataSourceTable, ReportView, ResponseTable } from "@/components/analytics";
import { LinkTrackingDashboardView } from "@/components/analytics/link-tracking/dashboard";
import { DocumentsPage } from "@/components/documents/documents-page";
import { LoginLoading, LoginPage } from "@/components/auth/login-page";
import { Brand } from "./brand";
import { Sidebar } from "./sidebar";
import { SurveysHub } from "./surveys-hub";
import { SurveyHeader } from "./survey-header";
import { GeneratePanel } from "./generate-panel";
import { WorkspaceModals } from "./workspace-modals";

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
  function generateReport(reportType: ReportType, inferentialBrief?: InferentialBrief, generalBrief?: GeneralBrief) {
    if (!formId && !sourceId) return;
    void run(async () => {
      await api("ai/report", "POST", { surveyId, formId: formId || null, sourceId: sourceId || null, reportType, inferentialBrief, generalBrief });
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
    <Sidebar
      mobile={mobile}
      hub={hub}
      formId={formId}
      sourceId={sourceId}
      recentItems={recentItems}
      onCloseMobile={() => setMobile(false)}
      onOpenSurveys={openSurveys}
      onOpenDocuments={openDocuments}
      onNewSurvey={() => surveyModal()}
      onOpenRecentForm={openRecentForm}
      onOpenRecentSource={openRecentSource}
      onSignOut={() => void run(async () => {
        if(!canLeave())return;setDraft(undefined);setFormId("");setSourceId("");setTab("forms");setSurveyId("");setHub("surveys");await api("session", "DELETE"); setSignedIn(false); setData(undefined);
      })}
    />
    <div className="main-column">
      <header className="mobile-header"><IconBtn tip="Open menu" onClick={() => setMobile(true)}><Menu size={20} /></IconBtn><Brand /></header>
      <SurveyHeader
        hub={hub}
        survey={survey}
        surveyId={surveyId}
        form={form}
        draft={draft}
        source={source}
        tab={tab}
        busy={busy}
        formsCount={forms.length}
        sourcesCount={sources.length}
        surveyTabs={surveyTabs}
        canLeave={canLeave}
        onOpenSurveys={openSurveys}
        onSelectSurvey={selectSurvey}
        onSetTab={setTab}
        onImportCsv={() => { setImportMode("form"); setImportOpen(true); }}
        onBlank={blank}
        onShare={f => void run(() => share(f))}
        onCopy={f => void run(() => copy(f))}
        onPdf={setPdf}
        onEditSurvey={surveyModal}
        onNewSurvey={() => surveyModal()}
        onCreateForm={() => { setFormId(""); setSourceId(""); setTab("generate"); }}
      />
      {hub === "documents" ? <DocumentsPage /> : <main className="content"><div className="content-inner">
        {!data ? <div role="status"><div className="loading-bar" aria-hidden><span /></div><p>Loading workspace…</p></div>
          : hub === "surveys" ? <SurveysHub
            data={data}
            searchBox={searchBox}
            surveySearch={surveySearch}
            filteredSurveys={filteredSurveys}
            onSearch={setSurveySearch}
            onNewSurvey={() => surveyModal()}
            onEditSurvey={surveyModal}
            onDeleteSurvey={id => askDelete("surveys", id)}
            onOpenSurvey={id => selectSurvey(id)}
          />
          : !survey ? <div className="panel empty"><div className="empty-icon"><FolderPlus /></div><h2>Create your first survey</h2><p>A survey groups related forms and their responses.</p><Button variant="primary" onClick={() => surveyModal()}>New Survey</Button></div>
          : tab === "generate" ? <GeneratePanel
            prompt={prompt}
            image={image}
            imageName={imageName}
            busy={busy}
            attachInput={attachInput}
            onPrompt={setPrompt}
            onLoadImage={loadImage}
            onClearImage={clearImage}
            onGenerate={() => void run(generate)}
          />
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
    <WorkspaceModals
      modal={modal}
      editing={editing}
      name={name}
      description={description}
      busy={busy}
      deleteTarget={deleteTarget}
      data={data}
      published={published}
      form={form}
      conflict={conflict}
      pdf={pdf}
      importOpen={importOpen}
      surveyId={surveyId}
      importMode={importMode}
      importBusy={importBusy}
      onName={setName}
      onDescription={setDescription}
      onCloseModal={() => setModal(null)}
      onSaveSurvey={() => void run(async () => {
        const result = await api<{ id: string }>(editing ? `surveys/${editing.id}` : "surveys", editing ? "PUT" : "POST", { name, description });
        await refresh(); selectSurvey(result.id, editing ? undefined : "data"); setModal(null);
      })}
      onAskDelete={askDelete}
      onConfirmDelete={() => void run(async () => {
        if (!deleteTarget) return;
        await api(`${deleteTarget.kind}/${deleteTarget.id}`, "DELETE");
        await refresh();
        if (deleteTarget.kind === "surveys") { setHub("surveys"); setSurveyId(""); setSourceId(""); setTab("dashboard"); }
        else if (deleteTarget.kind === "data-sources") { setSourceId(""); setTab("data"); }
        else { setFormId(""); setTab("data"); }
        setModal(null);
      })}
      onClosePublished={() => setPublished(false)}
      onCopyPublished={() => form && void run(async () => { await copy(form); setPublished(false); })}
      onCloseConflict={() => setConflict(undefined)}
      onClosePdf={() => setPdf(undefined)}
      onImportMode={setImportMode}
      onCloseImport={() => { if (!importBusy) setImportOpen(false); }}
      onImportCsv={importSurveyCsv}
    />
  </div>;
}
