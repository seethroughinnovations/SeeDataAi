"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ReportLoading } from "./report-history";
import { buildInferentialDocx } from "@/lib/export/inferential-docx";
import { buildGeneralDocx } from "@/lib/export/general-docx";
import type { GeneralReport, InferentialReport } from "@/lib/types";

function DocxPreview({
  build,
  onBlob,
}: {
  build: (native: boolean) => Promise<Blob>;
  onBlob: (blob: Blob | undefined) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Preparing Word report…");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Blob>();

  useEffect(() => {
    let active = true;
    setError("");
    setStatus("Preparing Word report…");
    onBlob(undefined);
    setPreview(undefined);
    Promise.all([build(true), build(false)])
      .then(([download, view]) => { if (active) { onBlob(download); setPreview(view); } })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not build the Word report."); });
    return () => { active = false; };
  }, [build, onBlob]);

  useEffect(() => {
    const node = host.current;
    if (!node || !preview) return;
    let active = true;
    node.innerHTML = "";
    setStatus("Opening Word preview…");
    import("docx-preview")
      .then(({ renderAsync }) => renderAsync(preview, node, undefined, {
        className: "docx-report",
        inWrapper: true,
        breakPages: false,
        renderHeaders: true,
        renderFooters: true,
        useBase64URL: true,
      }))
      .then(() => { if (active) setStatus(""); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not preview the Word report."); });
    return () => { active = false; };
  }, [preview]);

  useEffect(() => {
    const node = host.current;
    if (!node || !preview || status) return;
    const fit = () => {
      const pages = [...node.querySelectorAll<HTMLElement>("section.docx-report")];
      const wrapper = node.querySelector<HTMLElement>(".docx-report-wrapper");
      if (!pages.length || !wrapper) return;
      for (const page of pages) {
        page.style.transform = "none";
        page.style.marginBottom = "";
      }
      wrapper.style.minHeight = "";
      const scale = Math.min(1, Math.max(0.45, (node.clientWidth - 12) / pages[0].offsetWidth));
      for (const page of pages) {
        page.style.transformOrigin = "top center";
        page.style.transform = scale < 0.999 ? `scale(${scale})` : "none";
        page.style.marginBottom = scale < 0.999 ? `${18 - page.offsetHeight * (1 - scale)}px` : "";
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [preview, status]);

  return <section className="docx-preview-shell">
    {error && <p className="error docx-preview-status" role="alert">{error}</p>}
    {!error && status && <ReportLoading title={status} detail="Preparing tables and charts for preview." />}
    <div className="docx-preview-stage" hidden={!!status || !!error} ref={host} />
  </section>;
}

export function InferentialDocxPreview({
  report,
  onBlob,
}: {
  report: InferentialReport;
  onBlob: (blob: Blob | undefined) => void;
}) {
  const build = useCallback((native: boolean) => buildInferentialDocx(report, { native }), [report]);
  return <DocxPreview
    build={build}
    onBlob={onBlob}
  />;
}

export function GeneralDocxPreview({
  report,
  onBlob,
}: {
  report: GeneralReport;
  onBlob: (blob: Blob | undefined) => void;
}) {
  const build = useCallback((native: boolean) => buildGeneralDocx(report, { native }), [report]);
  return <DocxPreview
    build={build}
    onBlob={onBlob}
  />;
}
