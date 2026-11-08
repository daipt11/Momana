"use client";

import { cn } from "@/shared/utils/cn";

const variants = {
  default: "bg-surface-3 text-text-main",
  neutral: "bg-surface-3 text-text-main",
  primary: "bg-brand-500/10 text-brand-600 dark:text-brand-400",
  info: "bg-brand-500/10 text-brand-600 dark:text-brand-400",
  success: "bg-[#dcfae5] text-[#04250e] dark:bg-success/15 dark:text-success",
  positive: "bg-[#dcfae5] text-[#04250e] dark:bg-success/15 dark:text-success",
  warning: "bg-[#fffbeb] text-[#92400e] dark:bg-warning/15 dark:text-warning",
  error: "bg-[#ffedea] text-[#831c1e] dark:bg-danger/15 dark:text-danger",
  danger: "bg-[#ffedea] text-[#831c1e] dark:bg-danger/15 dark:text-danger",
  negative: "bg-[#ffedea] text-[#831c1e] dark:bg-danger/15 dark:text-danger",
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
          className={cn(
            "size-1.5 rounded-full",
            (variant === "success" || variant === "positive") && "bg-success",
            variant === "warning" && "bg-warning",
            (variant === "error" || variant === "danger" || variant === "negative") && "bg-danger",
            (variant === "info" || variant === "primary") && "bg-brand-500",
            (variant === "default" || variant === "neutral") && "bg-text-muted"
          )}
        />
      )}
      {icon && <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{icon}</span>}
      {children}
    </span>
  );
}
