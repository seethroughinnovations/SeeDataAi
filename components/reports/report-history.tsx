"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Download, History, LoaderCircle, X, FileChartColumn } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Report } from "@/lib/types";
import { buildDashboardDocx, buildGeneralDocx, generalDocxName } from "@/lib/export/general-docx";
import { buildInferentialDocx, downloadDocx, inferentialDocxName } from "@/lib/export/inferential-docx";
import { Button } from "@/components/ui";

export function ReportLoading({ title, detail }: { title: string; detail: string }) {
  return <div role="status" className="report-progress">
    <div aria-hidden="true"><FileChartColumn size={36} strokeWidth={1.5} /></div>
    <h2>{title}</h2><p>{detail}</p><span />
  </div>;
}

type Entry = Pick<Report, "id" | "generatedAt" | "responseCount">;

async function download(report: Report) {
  const { general, inferential } = report.data;
  const stamp = report.generatedAt.slice(0, 19).replace(/:/g, "-");
  if (general || inferential) {
    const name = general ? generalDocxName(general) : inferentialDocxName(inferential!);
    const blob = general ? await buildGeneralDocx(general) : await buildInferentialDocx(inferential!);
    downloadDocx(blob, name.replace(/\.docx$/i, "-" + stamp + ".docx"));
  } else {
    downloadDocx(await buildDashboardDocx(report.data), "Report-" + stamp + ".docx");
  }
}

export function ReportHistory({ latest, current, label, select, unit }: {
  latest: Report; current: Report; unit: "response" | "row"; label: string; select: (report?: Report) => void;
}) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const path = "reports/" + encodeURIComponent(latest.id);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setEntries(undefined);
    setError("");
    api<Entry[]>(path).then(rows => { if (active) setEntries(rows); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [open, path, latest.generatedAt]);

  async function choose(entry: Entry, save: boolean) {
    setPending(entry.id);
    setError("");
    try {
      const report = entry === latest ? latest : await api<Report>(path + "/" + entry.id.split("@").pop());
      if (save) await download(report);
      else {
        select(report === latest ? undefined : report);
        setOpen(false);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setPending(""); }
  }


  return <Dialog.Root open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
    <Dialog.Trigger asChild><Button><History />History</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className="report-history">
        <header><Dialog.Title>Report history</Dialog.Title><Dialog.Close className="icon-btn" aria-label="Close history" disabled={!!pending}><X size={18}/></Dialog.Close></header>
        <Dialog.Description>{label} · Saved automatically after each run</Dialog.Description>
        {error && <p role="alert" className="error">{error}</p>}
        {!entries && !error && <p role="status">Loading versions…</p>}
        {entries && [latest, ...entries].map((entry, index) => {
          const date = new Date(entry.generatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
          return <div className="history-row" key={entry.id} data-selected={entry.id === current.id}>
            <button disabled={!!pending} onClick={() => void choose(entry, false)} aria-current={entry.id === current.id}>
              <strong>{date}</strong>
              <small>{index === 0 ? "Latest · " : ""}{entry.responseCount} {unit}{entry.responseCount === 1 ? "" : "s"}{entry.id === current.id && " · Viewing"}</small>
            </button>
            <button disabled={!!pending} className="icon-btn" title="Download DOCX" aria-label={`Download DOCX from ${date}`} onClick={() => void choose(entry, true)}>
              {pending === entry.id ? <LoaderCircle className="spin" size={17}/> : <Download size={17}/>}
            </button>
          </div>;
        })}
        {entries?.length === 0 && <p>Earlier versions will appear here after your next run.</p>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
