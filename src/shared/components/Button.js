"use client";

import { cn } from "@/shared/utils/cn";

const primary = "bg-primary text-on-primary hover:bg-primary-hover";

const variants = {
  primary: primary,
  accent: primary,
  secondary: "border border-border bg-surface-3 text-text-main hover:bg-surface-2",
  outline: "border border-control-border bg-transparent text-text-main hover:bg-surface-2",
  ghost: "text-text-muted hover:bg-surface-2 hover:text-text-main",
  danger: "bg-danger text-on-danger hover:brightness-110",
  success: "bg-success text-on-success hover:brightness-110",
};

const sizes = {
  xs: "h-6 px-2.5 text-[11px] rounded-md gap-1.5",
  sm: "h-7 px-3 text-xs rounded-md",
  md: "h-8 px-4 text-sm rounded-md",
  lg: "h-9 px-5 text-sm rounded-md",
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
