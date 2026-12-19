"use client";
import type { ReactNode } from "react";

export function Kpi({ label, value, hint, icon }: { label: string; value: string; hint: string; icon: ReactNode }) {
  return (
    <div className="panel link-kpi">
      <div className="link-kpi-top">
        <span className="field-label">{label}</span>
        <span className="link-kpi-icon" aria-hidden="true">{icon}</span>
      </div>
      <strong className="link-kpi-value">{value}</strong>
      <p className="muted">{hint}</p>
    </div>
  );
}
