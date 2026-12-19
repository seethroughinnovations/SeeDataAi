"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Select } from "@base-ui/react/select";
import { Tooltip } from "@base-ui/react/tooltip";
import { Check, ChevronDown, Sparkles, X } from "lucide-react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactElement, ReactNode, SVGProps } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { useRender } from "@base-ui/react/use-render";
import { mergeProps } from "@base-ui/react/merge-props";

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

export function Button({ variant = "secondary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "success" | "accent" }) {
  // Adapted from the Coss UI button primitive.
  return useRender({ defaultTagName: "button", props: mergeProps<"button">(
    { type: "button", className: twMerge(clsx("btn", `btn-${variant}`, className)) },
    props
  ) });
}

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

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <Dialog.Root open onOpenChange={open => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content onOpenAutoFocus={event => {
        const field = (event.target as HTMLElement).querySelector<HTMLElement>("[data-initial-focus]");
        if (field) { event.preventDefault(); field.focus(); }
      }} className={`dialog ${wide ? "dialog-wide" : ""}`} aria-describedby={undefined}>
        <div className="dialog-head"><Dialog.Title>{title}</Dialog.Title><Tip label="Close"><Dialog.Close className="icon-btn" aria-label="Close"><X size={18} /></Dialog.Close></Tip></div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

type SelectBoxProps = {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  label: string;
  required?: boolean;
  disabled?: boolean;
};

/** Coss UI–style select built on Base UI. Use for every dropdown in the app. */
export function SelectBox({ value, onChange, options, placeholder = "Select an option", label, required, disabled }: SelectBoxProps) {
  const valid = options.some(option => option.value === value);
  const showPlaceholder = !options.some(option => option.value === "") && (!valid || !value || required !== undefined);
  const items = showPlaceholder
    ? [{ value: null as string | null, label: placeholder }, ...options.map(o => ({ value: o.value as string | null, label: o.label }))]
    : options.map(o => ({ value: o.value as string | null, label: o.label }));
  return <Select.Root
    value={valid ? value : null}
    onValueChange={next => onChange(next ?? "")}
    items={items}
    disabled={disabled}
    required={required}
    modal={false}
  >
    <div className="select-field">
      <Select.Trigger className="select-box-trigger" aria-label={label}>
        <Select.Value className="select-box-value" placeholder={placeholder} />
        <Select.Icon className="select-box-icon"><ChevronDown aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          className="select-box-positioner"
          side="bottom"
          align="start"
          sideOffset={4}
          alignItemWithTrigger={false}
          positionMethod="fixed"
          collisionPadding={8}
        >
          <Select.Popup className="select-box-popup">
            <Select.List>
              {items.map(item => item.value === null ? null : (
                <Select.Item key={item.value} value={item.value} className="select-box-item" label={item.label}>
                  <span className="select-box-indicator" aria-hidden="true">
                    <Select.ItemIndicator><Check /></Select.ItemIndicator>
                  </span>
                  <Select.ItemText className="select-box-item-text">{item.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </div>
  </Select.Root>;
}

export function Dropdown(props: SelectBoxProps) {
  return <SelectBox {...props} />;
}

export { toast } from "./toast";
