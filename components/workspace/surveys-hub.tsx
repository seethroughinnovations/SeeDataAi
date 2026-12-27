"use client";
import type { RefObject } from "react";
import { Menu } from "@base-ui/react/menu";
import { Ellipsis, FolderPlus, Search, SquarePen, Trash2 } from "lucide-react";
import type { Survey, Workspace } from "@/lib/types";
import { Button } from "@/components/ui";

export function SurveysHub({
  data,
  searchBox,
  surveySearch,
  filteredSurveys,
  onSearch,
  onNewSurvey,
  onEditSurvey,
  onDeleteSurvey,
  onOpenSurvey,
}: {
  data: Workspace;
  searchBox: RefObject<HTMLInputElement | null>;
  surveySearch: string;
  filteredSurveys: Survey[];
  onSearch: (value: string) => void;
  onNewSurvey: () => void;
  onEditSurvey: (survey: Survey) => void;
  onDeleteSurvey: (id: string) => void;
  onOpenSurvey: (id: string) => void;
}) {
  return <div className="stack page-stack">
    {!!data.surveys.length && <label className="page-search">
      <Search size={16} aria-hidden="true" />
      <input ref={searchBox} type="search" aria-label="Search surveys" aria-keyshortcuts="/"
        placeholder="Search surveys" value={surveySearch} onChange={e => onSearch(e.target.value)} />
      {!surveySearch && <kbd>/</kbd>}
    </label>}
    {!data.surveys.length ? (
      <div className="panel empty"><div className="empty-icon"><FolderPlus /></div><h2>Create your first survey</h2><p>Create a survey, then add a form to start collecting responses.</p><Button variant="primary" onClick={onNewSurvey}>New Survey</Button></div>
    ) : !filteredSurveys.length ? (
      <p>No matching surveys. <button className="link" onClick={() => onSearch("")}>Clear search</button></p>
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
                  <Menu.Root>
                    <Menu.Trigger className="icon-btn survey-options" aria-label={`Actions for ${s.name}`}>
                      <Ellipsis size={18} />
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Positioner align="end" sideOffset={4} className="survey-menu-position">
                        <Menu.Popup className="survey-menu">
                          <Menu.Item onClick={() => onEditSurvey(s)}><SquarePen size={16} />Edit survey</Menu.Item>
                          <Menu.Item onClick={() => onDeleteSurvey(s.id)}><Trash2 size={16} />Delete survey</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                </div>
              </div>
              <button className="card-title" onClick={() => onOpenSurvey(s.id)}>{s.name}</button>
              <p className="muted card-desc">{s.description || "No description provided."}</p>
              <div className="card-footer">
                <Button variant="primary" onClick={() => onOpenSurvey(s.id)}>Open survey</Button>
              </div>
            </article>
          );
        })}
      </div>
    )}
  </div>;
}
