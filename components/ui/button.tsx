"use client";
import type { ReactNode } from "react";
import { Button as AriaButton, type ButtonProps } from "react-aria-components";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Adapted from Untitled UI's React button (see UNTITLED-UI-LICENSE).
// Keep the workspace's variant names and native disabled prop for existing callers.
type Props = Omit<ButtonProps, "className" | "children"> & {
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  variant?: "primary" | "secondary" | "danger" | "success" | "accent";
};

export function Button({ variant = "secondary", type = "button", disabled, className, children, ...props }: Props) {
  return <AriaButton {...props} type={type} isDisabled={disabled}
    className={twMerge(clsx("group relative inline-flex items-center justify-center transition duration-100 ease-linear focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed", "btn", `btn-${variant}`, className))}>
    {children}
  </AriaButton>;
}
