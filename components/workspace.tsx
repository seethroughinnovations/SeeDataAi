"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChartColumn, ClipboardList, FolderClosed, ImagePlus, Paperclip, Search, SquarePen, Copy, ExternalLink, FileBarChart, FileDown, FileSpreadsheet, FolderPlus, LogOut, Menu, Plus, Share2, Table2, Trash2, X } from "lucide-react";
import { api } from "../lib/api";
import type { Form, ReportType, Survey, Workspace } from "../lib/types";
import { hasAnyReport, reportScopePrefix } from "../lib/reports";
import { publicFormPath, publicFormUrl, parseWorkspacePath, workspacePath, type WorkspaceHub as Hub, type WorkspaceTab as Tab } from "../lib/routes";
import { AiBadge, AiIcon, Button, IconBtn, IconLink, Modal, Tip, toast } from "./ui";
import { FormEditor, newField } from "./editor";
import { PdfStudio } from "./pdf-studio";
import { ReportView, ResponseTable } from "./analytics";
import { LinkTrackingDashboardView } from "./link-tracking";
import { DocumentsPage } from "./documents-page";
import { LoginLoading, LoginPage } from "./login-page";
export function WorkspaceApp() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<Workspace>();
  const [hub, setHub] = useState<Hub>("surveys");
  const [surveyId, setSurveyId] = useState("");
  const [formId, setFormId] = useState("");
  const [tab, setTab] = useState<Tab>("forms");
  const [draft, setDraft] = useState<Form>();
  const [modal, setModal] = useState<"survey" | "delete" | null>(null);
  const [editing, setEditing] = useState<Survey>();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "surveys" | "forms"; id: string }>();
  const [pdf, setPdf] = useState<Form>();
  const [mobile, setMobile] = useState(false);
  const [busy, setBusy] = useState(false);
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
        setHub("documents");setSurveyId("");setFormId("");setDraft(undefined);setTab("forms");
        return;
      }
      if(parsed.hub==="surveys" || !parsed.surveyId){
        setHub("surveys");setSurveyId("");setFormId("");setDraft(undefined);setTab("forms");
        return;
      }
      const selected=data?.surveys.find(s=>s.id===parsed.surveyId);
      if(!selected){
        setHub("surveys");setSurveyId("");setFormId("");setDraft(undefined);setTab("forms");
        return;
      }
      const found=parsed.formId
        ? data?.forms.find(f=>f.surveyId===selected.id && f.id===parsed.formId)
        : undefined;
      setHub("workspace");setSurveyId(selected.id);setFormId(found?.id||"");setDraft(undefined);
      setTab(found
        ? (parsed.tab==="builder"||parsed.tab==="report"?parsed.tab:"responses")
        : (parsed.tab==="report"||parsed.tab==="generate"||parsed.tab==="forms"?parsed.tab:"dashboard"));
    }
    const path=workspacePath(hub,surveyId,formId,tab);
    const initialRoute=firstRoute.current;
    firstRoute.current=false;
    if(initialRoute && !draft){
      // Prefer pathname; migrate leftover hash deep-links (`#/surveys/...`) once.
      const fromHash = location.hash.startsWith("#/") ? parseWorkspacePath(location.hash) : null;
      const parsed = fromHash || parseWorkspacePath(location.pathname);
      const canonical = workspacePath(parsed.hub, parsed.surveyId, parsed.formId, parsed.tab);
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
  },[data,hub,surveyId,formId,tab,draft]);
  useEffect(()=>{setQuery("");document.querySelector(".content")?.scrollTo(0,0)},[hub,surveyId,tab]);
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
  const forms = data?.forms.filter(f => f.surveyId === surveyId) || [];
  const filteredSurveys = data?.surveys.filter(s => {
    const q = surveySearch.trim().toLowerCase();
    if (!q) return true;
    return (s.name + " " + s.description).toLowerCase().includes(q);
  }) || [];
  const matches=(f:Form)=>(f.title+" "+f.description).toLowerCase().includes(query.trim().toLowerCase());
  const count = forms.reduce((n, f) => n + (data?.counts[f.id] || 0), 0);
  function openSurveys() {
    if (!canLeave()) return;
    setHub("surveys"); setSurveyId(""); setFormId(""); setDraft(undefined); setTab("forms"); setMobile(false);
  }
  function openDocuments() {
    if (!canLeave()) return;
    setHub("documents"); setSurveyId(""); setFormId(""); setDraft(undefined); setTab("forms"); setMobile(false);
  }
  function selectSurvey(id: string) {
    if (!canLeave()) return;
    setHub("workspace"); setSurveyId(id); setFormId(""); setDraft(undefined); setTab("dashboard"); setMobile(false);
  }
  function selectForm(f: Form, target: Tab = "responses") { setFormId(f.id); setDraft(undefined); setTab(target); }
  function surveyModal(s?: Survey) {
    setEditing(s); setName(s?.name || ""); setDescription(s?.description || ""); setModal("survey");
  }
  function blank() {
    setDraft({ id: "", surveyId, title: "Untitled Form", description: "", fields: [newField()], createdAt: "", version: 0 });
    setFormId(""); setTab("builder");
  }
  async function save(formToSave: Form) {
    try {
    const result = await api<{ id: string }>(formToSave.version ? `forms/${formToSave.id}` : "forms", formToSave.version ? "PUT" : "POST", formToSave);
    await refresh(); setDraft(undefined); setFormId(result.id); setTab("responses"); toast("Form saved."); setPublished(!formToSave.version);
    } catch(e){
      if((e as Error).message.includes("form changed")){
        setConflict((await api<Workspace>("workspace")).forms.find(f=>f.id===formToSave.id));
      }
      throw e;
    }
  }
  async function generate() {
    const result = await api<Pick<Form, "title" | "description" | "fields">>("ai/form", "POST", { prompt, image: image || undefined });
    setDraft({ ...result, id: "", surveyId, createdAt: "", version: 0 }); setFormId(""); setTab("builder");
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
  function askDelete(kind: "surveys" | "forms", id: string) { setDeleteTarget({ kind, id }); setModal("delete"); }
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
  function generateReport(reportType: ReportType) {
    void run(async () => {
      await api("ai/report", "POST", { surveyId, formId: formId || null, reportType });
      await refresh();
      toast("Report generated and saved. Switch types to preview others.");
    });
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
      <div className="sidebar-footer"><button className="survey-link" onClick={() => void run(async () => {
        if(!canLeave())return;setDraft(undefined);setFormId("");setTab("forms");setSurveyId("");setHub("surveys");await api("session", "DELETE"); setSignedIn(false); setData(undefined);
      })}><LogOut /><span>Sign out</span></button></div>
    </aside>
    <div className="main-column">
      <header className="mobile-header"><IconBtn tip="Open menu" onClick={() => setMobile(true)}><Menu size={20} /></IconBtn><Brand /></header>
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
            <div>
              <h1>Create form <AiBadge /></h1>
              <p className="muted">Create a form from a prompt or image.</p>
            </div>
            <Button onClick={blank}><Plus size={16} /> Start blank</Button>
          </div>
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
          <div className="section-head top-head"><div><span className="pill">Form Workspace</span><h1>{draft?.title || form?.title}</h1><p className="muted">{draft?.description || form?.description || ""}</p></div>
            {form && !draft && <div className="actions form-header-actions"><Button onClick={() => void run(() => share(form))} title="Share form link"><Share2 size={15} /> Share</Button><Button onClick={() => void run(() => copy(form))} title="Copy form link"><Copy size={15} /> Copy link</Button><a className="btn btn-secondary" href={publicFormPath(form.surveyId, form.id)} target="_blank" rel="noreferrer" title="Open form in a new tab"><ExternalLink size={15} /> Open</a><Button onClick={() => setPdf(form)}><FileDown size={15} /> PDF</Button></div>}</div>
          {form && !draft && <nav className="tabs">
            {([["responses", "Responses", false], ["builder", "Form Builder", true], ["report", "AI Report", true]] as const).map(([key, label, ai]) =>
              <button key={key} className={tab === key ? "active" : ""} onClick={() => {if(tab!==key && canLeave()) setTab(key)}}>{label}{ai && <AiBadge />}</button>)}
          </nav>}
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
          <div className="section-head top-head"><div><span className="pill"><FileSpreadsheet size={12} /> Survey Workspace</span><h1>{survey.name}</h1>
            <p className="muted">{survey.description || "Create forms and review responses together."}</p></div>
            <div className="actions"><Button onClick={() => surveyModal(survey)}><SquarePen />Edit survey</Button><Button variant="primary" onClick={() => { setFormId(""); setTab("generate"); }}><Plus size={16} /> Create form <AiBadge /></Button></div></div>
          <nav className="tabs">
            <button className={tab === "dashboard" ? "active" : ""} onClick={() => setTab("dashboard")}><ChartColumn size={16} /> Dashboard</button>
            <button className={tab === "forms" ? "active" : ""} onClick={() => setTab("forms")}><FileSpreadsheet size={16} /> Forms <span className="badge badge-forms">{forms.length}</span></button>
            <button className={tab === "report" ? "active" : ""} onClick={() => setTab("report")}><FileBarChart size={16} /> Survey report <AiBadge /></button></nav>
        </>}
      </header>}
      <main className="content"><div className="content-inner">
        {!data ? <p>Loading workspace…</p>
          : hub === "documents" ? <DocumentsPage />
          : hub === "surveys" ? <div className="stack page-stack">
            <div className="section-head top-head page-head">
              <div>
                <h1>Surveys</h1>
                <p className="muted">Open a survey to manage forms, responses, and reports.</p>
              </div>
              <Button variant="primary" onClick={() => surveyModal()}><Plus size={16} /> New survey</Button>
            </div>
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
                  const responses = surveyForms.reduce((n, f) => n + (data.counts[f.id] || 0), 0);
                  return (
                    <article className="panel resource-card survey-card" key={s.id}>
                      <div className="card-meta">
                        <span className="badge badge-forms">{surveyForms.length} {surveyForms.length === 1 ? "form" : "forms"}</span>
                        <span className="badge badge-responses">{responses} {responses === 1 ? "response" : "responses"}</span>
                        <IconBtn className="card-icon-btn" tip="Edit survey" onClick={() => surveyModal(s)}>
                          <SquarePen size={15} />
                        </IconBtn>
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
          : tab === "dashboard" ? <LinkTrackingDashboardView surveyId={surveyId} forms={forms} />
          : tab === "report" ? <ReportView key={reportScopePrefix(form?.id, surveyId)} reports={data.reports} scopePrefix={reportScopePrefix(form?.id, surveyId)} count={form ? data.counts[form.id] || 0 : count} generate={generateReport} busy={busy} />
          : <div className="stack">
            {!!forms.length && <div className="section-head"><input className="form-search" type="search" aria-label="Search forms" placeholder="Search forms" value={query} onChange={e=>setQuery(e.target.value)}/><Button onClick={blank}>Start blank</Button></div>}
            {!!forms.length && !forms.some(matches) && <p>No matching forms. <button className="link" onClick={()=>setQuery("")}>Clear search</button></p>}
            {forms.length ? <div className="cards-grid">{forms.filter(matches).map(f => {
              const responseCount = data.counts[f.id] || 0;
              return <article className="panel resource-card form-card" key={f.id}>
              <div className="card-meta">
                <span className="badge badge-fields">{f.fields.length} {f.fields.length === 1 ? "field" : "fields"}</span>
                <span className="badge badge-responses">{responseCount} {responseCount === 1 ? "response" : "responses"}</span>
                {hasAnyReport(data.reports, `form_${f.id}`) && <span className="badge badge-report"><AiIcon size={11} /> AI Report</span>}
                <IconBtn className="card-icon-btn" tip="Delete form" onClick={() => askDelete("forms", f.id)}><Trash2 size={15} /></IconBtn>
              </div>
              <button className="card-title" onClick={() => selectForm(f)}>{f.title}</button>
              <p className="muted card-desc">{f.description || "No description provided."}</p>
              <div className="card-footer">
                <div className="card-primary-actions">
                  <Button variant="primary" onClick={() => selectForm(f)}><Table2 size={15} /> Responses</Button>
                  <Button onClick={() => selectForm(f, "builder")}><SquarePen size={15} /> Edit</Button>
                </div>
                <div className="card-icon-actions">
                  <IconBtn className="card-icon-btn" tip="AI report" onClick={() => selectForm(f, "report")}><AiIcon size={15} /></IconBtn>
                  <IconBtn className="card-icon-btn" tip="Export PDF" onClick={() => setPdf(f)}><FileDown size={15} /></IconBtn>
                  <IconBtn className="card-icon-btn" tip="Copy link" onClick={() => void run(() => copy(f))}><Copy size={15} /></IconBtn>
                  <IconLink className="card-icon-btn" tip="Open form" href={publicFormPath(f.surveyId, f.id)} target="_blank" rel="noreferrer"><ExternalLink size={15} /></IconLink>
                </div>
              </div>
            </article>;
            })}</div> : <div className="panel empty"><div className="empty-icon"><Plus size={24} /></div><h2>No forms in this survey yet</h2>
              <p className="muted">Describe a form or upload an image to generate a questionnaire.</p>
              <div className="actions"><Button variant="primary" onClick={() => setTab("generate")}><Plus size={16} /> Create form <AiBadge /></Button><Button onClick={blank}><Plus size={16} /> Start blank</Button></div></div>}

          </div>}
      </div></main>
    </div>
    {modal === "survey" && <Modal title={editing ? "Edit survey" : "New survey"} onClose={() => setModal(null)}>
      <form className="stack survey-form" onSubmit={e => { e.preventDefault(); void run(async () => {
        const result = await api<{ id: string }>(editing ? `surveys/${editing.id}` : "surveys", editing ? "PUT" : "POST", { name, description });
        await refresh(); selectSurvey(result.id); setModal(null);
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
      <p>Delete “{deleteTarget.kind==="forms"?data?.forms.find(f=>f.id===deleteTarget.id)?.title:editing?.name}” and remove this {deleteTarget.kind === "surveys" ? "survey and all its forms" : "form"} and its responses and reports? This cannot be undone.</p>
      <div className="actions"><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void run(async () => {
        await api(`${deleteTarget.kind}/${deleteTarget.id}`, "DELETE");
        await refresh();
        if (deleteTarget.kind === "surveys") { setHub("surveys"); setSurveyId(""); setTab("dashboard"); }
        else { setFormId(""); setTab("dashboard"); }
        setModal(null);
      })}>Delete</Button></div></Modal>}
    {published && form && <Modal title="Form published" onClose={()=>setPublished(false)}><p>{form.title} is ready to share.</p><div className="actions"><Button variant="primary" onClick={()=>void run(async()=>{await copy(form);setPublished(false)})}>Copy link</Button><a className="btn" target="_blank" rel="noreferrer" href={publicFormPath(form.surveyId, form.id)}>Open form</a></div></Modal>}
    {conflict && <Modal title="The published form changed" onClose={()=>setConflict(undefined)}><p>Your edits are still open. Review the current version before reloading.</p><h3>{conflict.title}</h3>{conflict.fields.map(f=><p key={f.id}>{f.label} · {f.type}</p>)}<Button onClick={()=>setConflict(undefined)}>Keep editing</Button><Button onClick={()=>location.reload()}>Reload published version</Button></Modal>}
    {pdf && <PdfStudio form={pdf} onClose={() => setPdf(undefined)} />}
  </div>;
}
function Brand() {
  return <span className="brand"><span className="brand-icon"><img src="/icon-logo.png" alt="" width={26} height={26} /></span><strong>See Through</strong></span>;
}
