"use client";
import type { RefObject } from "react";
import { ArrowRight, ImagePlus, Paperclip, X } from "lucide-react";
import { Tip } from "@/components/ui";

export function GeneratePanel({
  prompt,
  image,
  imageName,
  busy,
  attachInput,
  onPrompt,
  onLoadImage,
  onClearImage,
  onGenerate,
}: {
  prompt: string;
  image: string;
  imageName: string;
  busy: boolean;
  attachInput: RefObject<HTMLInputElement | null>;
  onPrompt: (value: string) => void;
  onLoadImage: (file?: File) => void;
  onClearImage: () => void;
  onGenerate: () => void;
}) {
  return <div className="create-form-ai">
    <div className="create-form-hero">
      <h2>Prompt your form into shape</h2>
      <p className="muted">Describe the audience and questions, or attach a form image — then generate a draft.</p>
    </div>
    <div
      className="ai-composer"
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); onLoadImage(e.dataTransfer.files[0]); }}
    >
      {(image || imageName) && (
        <div className="ai-composer-files">
          <span className="ai-file-chip">
            <ImagePlus size={14} />
            <span>{imageName || "1 image"}</span>
            <button type="button" className="ai-file-remove" aria-label="Remove attachment" onClick={onClearImage}><X size={12} /></button>
          </span>
        </div>
      )}
      <textarea
        className="ai-composer-input"
        rows={4}
        value={prompt}
        placeholder="Describe the audience, purpose and questions…"
        onChange={e => onPrompt(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (!busy && (prompt.trim() || image)) onGenerate();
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
            onChange={e => onLoadImage(e.target.files?.[0])}
          />
        </div>
        <Tip label={busy ? "Generating…" : "Generate draft"}>
          <button
            type="button"
            className="ai-send-btn"
            aria-label="Generate draft"
            disabled={busy || (!prompt.trim() && !image)}
            onClick={onGenerate}
          >
            <ArrowRight size={18} />
          </button>
        </Tip>
      </div>
    </div>
  </div>;
}
