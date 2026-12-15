"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { useRender } from "@base-ui/react/use-render";
import { mergeProps } from "@base-ui/react/merge-props";

export function Button({ variant = "secondary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "success" | "accent" }) {
  // Adapted from the Coss UI button primitive.
  return useRender({ defaultTagName: "button", props: mergeProps<"button">(
    { type: "button", className: twMerge(clsx("btn", `btn-${variant}`, className)) },
    props
  ) });
}
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <Dialog.Root open onOpenChange={open => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className={`dialog ${wide ? "dialog-wide" : ""}`} aria-describedby={undefined}>
        <div className="dialog-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><button className="icon-btn" aria-label="Close"><X size={18} /></button></Dialog.Close></div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
export function Dropdown({ value, onChange, options, placeholder = "Select an option", label, required = false }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; placeholder?: string; label: string; required?: boolean }) {
  return <Select.Root value={value || null} onValueChange={v => onChange(v ?? "")} items={options} required={required}>
    <Select.Trigger className="coss-select" aria-label={label}><Select.Value placeholder={placeholder} /><Select.Icon><ChevronDown size={16} /></Select.Icon></Select.Trigger>
    <Select.Portal><Select.Positioner className="coss-positioner" sideOffset={5}><Select.Popup className="coss-popup"><Select.List>{options.map(o => <Select.Item key={o.value} value={o.value} className="coss-option"><Select.ItemText>{o.label}</Select.ItemText><Select.ItemIndicator><Check size={15} /></Select.ItemIndicator></Select.Item>)}</Select.List></Select.Popup></Select.Positioner></Select.Portal>
  </Select.Root>;
}
