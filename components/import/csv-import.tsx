"use client";
import { useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { MAX_CSV_BYTES, downloadCsv, readCsvFile } from "@/lib/csv";

export function CsvDropzone({
  file,
  onFile,
  disabled,
}: {
  file?: File | null;
  onFile: (file: File | null) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState("");

  async function accept(next?: File) {
    setError("");
    if (!next) { onFile(null); return; }
    try {
      await readCsvFile(next);
      onFile(next);
    } catch (e) {
      onFile(null);
      setError(e instanceof Error ? e.message : "Could not read CSV.");
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="csv-uploader">
      <div
        className={`csv-dropzone ${drag ? "dragging" : ""} ${file ? "has-file" : ""}`}
        onDragOver={e => { e.preventDefault(); if (!disabled) setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => {
          e.preventDefault();
          setDrag(false);
          if (!disabled) void accept(e.dataTransfer.files[0]);
        }}
      >
        <div className="csv-dropzone-icon" aria-hidden="true"><FileSpreadsheet size={20} /></div>
        <p className="csv-dropzone-title">{file ? file.name : "Drop your CSV here"}</p>
        <p className="csv-dropzone-hint">.csv (max. {Math.round(MAX_CSV_BYTES / (1024 * 1024))}MB)</p>
        <div className="csv-dropzone-actions">
          <Button disabled={disabled} onClick={() => input.current?.click()}>
            <Upload size={15} /> {file ? "Replace CSV" : "Select CSV"}
          </Button>
          {file && <Button disabled={disabled} onClick={() => { void accept(undefined); if (input.current) input.current.value = ""; }}>Remove</Button>}
        </div>
        <input
          ref={input}
          className="sr-only"
          type="file"
          accept=".csv,text/csv"
          disabled={disabled}
          onChange={e => void accept(e.target.files?.[0])}
        />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

export function ImportCsvModal({
  title = "Import CSV",
  description,
  sampleName,
  sampleCsv,
  busy,
  modes,
  mode,
  onMode,
  onClose,
  onImport,
}: {
  title?: string;
  description: string;
  sampleName: string;
  sampleCsv: string;
  busy?: boolean;
  modes?: { id: string; label: string; hint: string }[];
  mode?: string;
  onMode?: (id: string) => void;
  onClose: () => void;
  onImport: (file: File) => Promise<void> | void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack csv-import-modal">
        {!!modes?.length && (
          <fieldset className="csv-import-modes">
            <legend>Import as</legend>
            {modes.map(item => (
              <label key={item.id} className={`csv-import-mode${mode === item.id ? " selected" : ""}`}>
                <input
                  type="radio"
                  name="csv-import-mode"
                  checked={mode === item.id}
                  disabled={busy}
                  onChange={() => onMode?.(item.id)}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span className="muted">{item.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <p className="muted">
          {description}{" "}
          <button
            type="button"
            className="csv-sample-link"
            disabled={busy}
            onClick={() => downloadCsv(sampleName, sampleCsv)}
          >
            Download sample CSV
          </button>
        </p>
        <CsvDropzone file={file} onFile={next => { setFile(next); setError(""); }} disabled={busy} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions csv-import-actions">
          <Button disabled={busy} onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={busy || !file}
            onClick={() => {
              if (!file) return;
              setError("");
              void Promise.resolve(onImport(file)).catch(e => {
                setError(e instanceof Error ? e.message : "Import failed.");
              });
            }}
          >
            <Upload size={15} /> {busy ? "Importing…" : "Import CSV"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
