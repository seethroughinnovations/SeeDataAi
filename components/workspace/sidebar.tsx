"use client";
import { Grid01 as ClipboardList, Table as FileSpreadsheet, File02 as FileText, Folder as FolderClosed, LogOut01 as LogOut, Plus, XClose as X } from "@untitledui/icons";
import type { DataSource, Form } from "@/lib/types";
import { IconBtn, Tip } from "@/components/ui";
import { Brand } from "./brand";

type RecentItem =
  | { kind: "form"; item: Form }
  | { kind: "source"; item: DataSource };

export function Sidebar({
  mobile,
  hub,
  formId,
  sourceId,
  recentItems,
  onCloseMobile,
  onOpenSurveys,
  onOpenDocuments,
  onNewSurvey,
  onOpenRecentForm,
  onOpenRecentSource,
  onSignOut,
}: {
  mobile: boolean;
  hub: "surveys" | "documents" | "workspace";
  formId: string;
  sourceId: string;
  recentItems: RecentItem[];
  onCloseMobile: () => void;
  onOpenSurveys: () => void;
  onOpenDocuments: () => void;
  onNewSurvey: () => void;
  onOpenRecentForm: (form: Form) => void;
  onOpenRecentSource: (source: DataSource) => void;
  onSignOut: () => void;
}) {
  return <>
    {mobile && <button className="sidebar-backdrop" aria-label="Close menu" onClick={onCloseMobile} />}
    <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
      <div className="brand-row"><button onClick={onOpenSurveys}><Brand /></button><IconBtn className="mobile-only" tip="Close menu" onClick={onCloseMobile}><X size={18} /></IconBtn></div>
      <div className="sidebar-cta">
        <button className="btn btn-primary sidebar-primary" onClick={() => { onCloseMobile(); onNewSurvey(); }}>
          <Plus size={16} /><span>New survey</span>
        </button>
      </div>
      <nav className="sidebar-list sidebar-nav" aria-label="Workspace">
        <button className="survey-link" aria-current={hub === "surveys" || hub === "workspace" ? "true" : undefined} onClick={onOpenSurveys}>
          <ClipboardList /><span>Surveys</span>
        </button>
        <button className="survey-link" aria-current={hub === "documents" ? "true" : undefined} onClick={onOpenDocuments}>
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
                  onClick={() => kind === "form" ? onOpenRecentForm(item) : onOpenRecentSource(item)}
                >
                  {kind === "form" ? <FileText /> : <FileSpreadsheet />}
                  <span className="sidebar-recent-title">{item.title}</span>
                </button>
              </Tip>
            )) : <p>No data yet.</p>}
          </nav>
        </section>
      </div>
      <div className="sidebar-footer"><button className="survey-link" onClick={onSignOut}><LogOut /><span>Sign out</span></button></div>
    </aside>
  </>;
}
