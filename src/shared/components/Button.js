"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  primary: "bg-text-main hover:opacity-90 text-surface disabled:opacity-50",
  accent: "bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50",
  secondary: "bg-surface border border-border hover:bg-surface-2 text-text-main disabled:opacity-50",
  outline: "bg-surface border border-border hover:bg-surface-2 text-text-main disabled:opacity-50",
  ghost: "text-text-muted hover:bg-surface-2 hover:text-text-main disabled:opacity-50",
  danger: "bg-danger hover:opacity-90 text-white disabled:opacity-50",
  success: "bg-success hover:opacity-90 text-white disabled:opacity-50",
};

const sizes = {
  xs: "h-6 px-2.5 text-[11px] rounded-[6px] gap-1.5",
  sm: "h-7 px-3 text-xs rounded-[6px]",
  md: "h-8 px-4 text-sm rounded-[6px]",
  lg: "h-9 px-5 text-sm rounded-[6px]",
};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  ...props
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium tabular-nums transition-colors duration-150 ease-out cursor-pointer",
        "focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span aria-hidden="true" className={cn("material-symbols-outlined animate-spin", size === "xs" ? "text-[14px]" : "text-[16px]")}>progress_activity</span>
      ) : icon ? (
        <span aria-hidden="true" className={cn("material-symbols-outlined", size === "xs" ? "text-[14px]" : "text-[16px]")}>{icon}</span>
      ) : null}
      {children}
      {iconRight && !loading && (
        <span aria-hidden="true" className={cn("material-symbols-outlined", size === "xs" ? "text-[14px]" : "text-[16px]")}>{iconRight}</span>
      )}
    </button>
  );
}
