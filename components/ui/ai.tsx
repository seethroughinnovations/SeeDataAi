"use client";
import { Sparkles } from "lucide-react";
import type { SVGProps } from "react";
import { twMerge } from "tailwind-merge";

export const chartColors = ["#111111", "#4a4a4a", "#737373", "#9a9a9a", "#2f2f2f"];

/** Sparkle mark used for AI features (icon-only or with the AI badge). */
export function AiIcon({ size = 12, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return <Sparkles size={size} className={twMerge("ai-icon", className)} aria-hidden="true" {...props} />;
}

/** Gradient AI badge — `label` false for icon-only. */
export function AiBadge({ label = true, className }: { label?: boolean; className?: string }) {
  return (
    <span className={twMerge("badge badge-ai", !label && "badge-ai-icon", className)} aria-label="AI">
      <AiIcon size={label ? 9 : 12} />
      {label ? <span>AI</span> : null}
    </span>
  );
}
