import type { ReactNode } from "react";
import { File02, Table, Trash01 } from "@untitledui/icons";
import { IconBtn } from "@/components/ui";

type DataCardProps = {
  kind: "table" | "form";
  title: string;
  description: string;
  count: number;
  onOpen: () => void;
  onDelete: () => void;
  children: ReactNode;
};

export function DataCard({ kind, title, description, count, onOpen, onDelete, children }: DataCardProps) {
  const table = kind === "table";
  const Icon = table ? Table : File02;
  const unit = table ? "row" : "response";

  return <article className="panel data-card">
    <div className="data-identity">
      <span className="data-symbol"><Icon size={22} aria-hidden="true" /></span>
      <div>
        <h3><button onClick={onOpen}>{title}</button></h3>
        {description && <p className="muted">{description}</p>}
        <div className="data-meta">
          <span>{table ? "Data table" : "Form"}</span>
          <span>{count.toLocaleString()} {unit}{count === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
    <div className="data-actions">
      {children}
      <IconBtn className="data-delete" tip={table ? "Delete data table" : "Delete form"} onClick={onDelete}>
        <Trash01 size={16} />
      </IconBtn>
    </div>
  </article>;
}
