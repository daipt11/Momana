"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default: "bg-text-muted/12 text-text-main",
  neutral: "bg-text-muted/12 text-text-main",
  primary: "bg-primary/15 text-primary-ink",
  info: "bg-info/12 text-info",
  success: "bg-success/12 text-success-ink",
  positive: "bg-success/12 text-success-ink",
  warning: "bg-warning/12 text-warning",
  error: "bg-danger/12 text-danger-ink",
  danger: "bg-danger/12 text-danger-ink",
  negative: "bg-danger/12 text-danger-ink",
};

const sizes = {
  sm: "h-4 px-1.5 text-[10px]",
  md: "h-5 px-2 text-xs",
  lg: "h-6 px-2.5 text-xs",
};

export default function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  icon,
  className,
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium tabular-nums",
        variants[variant] || variants.default,
        sizes[size] || sizes.md,
        className
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            (variant === "success" || variant === "positive") && "bg-success",
            variant === "warning" && "bg-warning",
            (variant === "error" || variant === "danger" || variant === "negative") && "bg-danger",
            variant === "info" && "bg-info",
            variant === "primary" && "bg-primary",
            (variant === "default" || variant === "neutral") && "bg-text-muted"
          )}
        />
      )}
      {icon && <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{icon}</span>}
      {children}
    </span>
  );
}
