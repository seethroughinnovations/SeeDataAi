"use client";
import { Tooltip } from "@base-ui/react/tooltip";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactElement } from "react";
import { twMerge } from "tailwind-merge";

export function Tip({ label, children, side = "top" }: { label: string; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  if (!label) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={80} closeDelay={40} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={8} className="ui-tooltip-positioner">
          <Tooltip.Popup className="ui-tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function IconBtn({ tip, className, "aria-label": ariaLabel, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tip: string }) {
  return (
    <Tip label={tip}>
      <button type="button" className={twMerge("icon-btn", className)} aria-label={ariaLabel || tip} {...props} />
    </Tip>
  );
}

export function IconLink({ tip, className, "aria-label": ariaLabel, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { tip: string }) {
  return (
    <Tip label={tip}>
      <a className={twMerge("icon-btn", className)} aria-label={ariaLabel || tip} {...props}>{children}</a>
    </Tip>
  );
}
