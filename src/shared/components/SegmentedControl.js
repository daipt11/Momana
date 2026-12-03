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
        "inline-flex items-center gap-1 p-1 rounded-lg overflow-x-auto",
        "border border-border bg-field",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "shrink-0 px-3 rounded-md font-medium transition-colors duration-250 ease-in-out cursor-pointer",
            "focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none",
            sizes[size] || sizes.md,
            value === option.value
              ? "bg-primary text-on-primary"
              : "text-text-muted hover:bg-surface-3 hover:text-text-main"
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
