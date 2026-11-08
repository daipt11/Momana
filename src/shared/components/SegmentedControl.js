"use client";

import { cn } from "@/shared/utils/cn";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    sm: "h-6 text-xs",
    md: "h-7 text-sm",
    lg: "h-8 text-sm",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center p-0.5 rounded-[6px] overflow-x-auto",
        "bg-surface-2",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "shrink-0 px-3 rounded-[6px] font-medium transition-colors cursor-pointer",
            "focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none",
            sizes[size] || sizes.md,
            value === option.value
              ? "bg-surface border border-border text-text-main"
              : "border border-transparent text-text-muted hover:text-text-main"
          )}
        >
          {option.icon && (
            <span className="material-symbols-outlined text-[16px] mr-1.5 align-middle">
              {option.icon}
            </span>
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
