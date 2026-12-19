"use client";
import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";
import type { ReactNode } from "react";

export const toastManager = Toast.createToastManager();

type ToastTone = "success" | "error" | "info";

export function toast(message: string, options?: { type?: ToastTone; description?: string }) {
  return toastManager.add({
    title: message,
    description: options?.description,
    type: options?.type || "success",
  });
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map(item => (
    <Toast.Root key={item.id} toast={item} className={`toast-root toast-${item.type || "info"}`}>
      <Toast.Content className="toast-content">
        <div className="toast-text">
          {item.title ? <Toast.Title className="toast-title" /> : null}
          {item.description ? <Toast.Description className="toast-description" /> : null}
        </div>
        <Toast.Close className="toast-close" aria-label="Dismiss"><X size={14} /></Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={toastManager} timeout={4000} limit={4}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="toast-viewport">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
