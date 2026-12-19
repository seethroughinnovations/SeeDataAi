"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Tip } from "./tooltip";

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
