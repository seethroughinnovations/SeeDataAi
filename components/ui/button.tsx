"use client";
import type { ButtonHTMLAttributes } from "react";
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
