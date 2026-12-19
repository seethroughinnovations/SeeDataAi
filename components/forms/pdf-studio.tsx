"use client";
import { useState } from "react";
import type { Form, ResponseRecord } from "@/lib/types";
import { Button, Modal, SelectBox } from "@/components/ui";

export function PdfStudio({ form, response, onClose }: { form: Form; response?: ResponseRecord; onClose: () => void }) {
  const [paper, setPaper] = useState<"a4" | "letter">("a4");
  const [org, setOrg] = useState("See Through");
  const [metadata, setMetadata] = useState(true);
  const [signature, setSignature] = useState(true);
  const [instructions, setInstructions] = useState(true);
  const [lines, setLines] = useState(5);
  async function download(print = false) {
    const printWindow = print ? window.open("", "_blank") : null;
    if (print && !printWindow) return;
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ format: paper, unit: "mm" });
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    let y = 20;
    const space = (amount: number) => { if (y + amount > height - 20) { doc.addPage(); y = 20; } };
    const text = (value: string, size: number) => {
      doc.setFontSize(size);
      const wrapped: string[] = doc.splitTextToSize(value || " ", width - 32);
      for (const line of wrapped) { space(7); doc.text(line, 16, y); y += size * 0.45; }
    };
    doc.setTextColor(75, 75, 75); text(org, 11);
    doc.setTextColor(17, 17, 17); text(form.title, 19); text(form.description, 10); y += 5;
    if (metadata) { text("Respondent: ____________________    Date: ______________", 10); y += 5; }
    if (instructions && !response) { text("Complete the questions below. Required questions are marked *.", 10); y += 4; }
    const fields = response?.fields || form.fields;
    fields.forEach((f, i) => {
      space(f.helpText ? 26 : 18); text(`${i + 1}. ${f.label}${f.required ? " *" : ""}`, 12);
      if (f.helpText) text(f.helpText, 10);
      if (response) {
        const value = response.answers[f.id];
        text(["image", "images"].includes(f.type) && value ? "Image available in response details" : Array.isArray(value) ? value.join(", ") : String(value ?? "—"), 10);
      } else if (["select", "radio", "checkbox"].includes(f.type)) {
        for (const o of f.options || []) text("[ ]  " + o, 10);
      } else if (f.type === "rating") text("1     2     3     4     5", 11);
      else for (let n = 0; n < (f.type === "textarea" ? lines : 1); n++) {
        space(8); doc.setDrawColor(190); doc.line(18, y + 4, width - 16, y + 4); y += 7;
      }
      y += 5;
    });
    if (signature) { space(18); text("Signature: ________________________", 10); }
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setFontSize(9); doc.text(`Page ${p} of ${pages}`, width - 35, height - 10); }
    if (printWindow) {
      doc.autoPrint();
      printWindow.location.href = doc.output("bloburl").toString();
    } else {
      doc.save(form.title.replace(/[^a-z0-9]+/gi, "_") + ".pdf");
    }
  }
  return <Modal title="Printable Form & PDF Studio" onClose={onClose} wide>
    <div className="editor-grid"><div className="stack-sm">
      <label className="field-label">Paper size<SelectBox label="Paper size" value={paper} onChange={value => setPaper(value as typeof paper)} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }]} /></label>
      <label className="field-label">Organization<input value={org} onChange={e => setOrg(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={metadata} onChange={e => setMetadata(e.target.checked)} /> Respondent information</label>
      <label className="check"><input type="checkbox" checked={instructions} onChange={e => setInstructions(e.target.checked)} /> Instructions</label>
      <label className="check"><input type="checkbox" checked={signature} onChange={e => setSignature(e.target.checked)} /> Signature block</label>
      <label className="field-label">Writing lines<SelectBox label="Writing lines" value={String(lines)} onChange={value => setLines(Number(value))} options={[3,4,5,6,8].map(n => ({ value: String(n), label: String(n) }))} /></label>
      <Button variant="primary" onClick={() => void download()}>Download PDF</Button>
      <Button className="btn-export" onClick={() => void download(true)}>Print PDF</Button>
    </div><div className="paper"><span className="eyebrow">{org}</span><h2>{form.title}</h2><p>{form.description}</p>
      {metadata && <p>Respondent: __________ Date: ______</p>}
      {instructions && !response && <p>Complete the questions below.</p>}
      {(response?.fields || form.fields).map((f, i) => <div className="paper-field" key={f.id}><strong>{i + 1}. {f.label}</strong>{f.helpText && <p>{f.helpText}</p>}
        {response ? <p>{(["image", "images"].includes(f.type) && response.answers[f.id] ? "Image available in response details" : String(response.answers[f.id] ?? "—"))}</p> : <p>{f.options && ["select","radio","checkbox"].includes(f.type) ? f.options.join(" · ") : "________________________"}</p>}</div>)}
      {signature && <p>Signature: __________________</p>}
    </div></div>
  </Modal>;
}
