"use client";

import { useId } from "react";
import { cn } from "@/shared/utils/cn";

export default function Select({
  label,
  options = [],
  value,
  onChange,
  placeholder = "Select an option",
  error,
  hint,
  disabled = false,
  required = false,
  className,
  selectClassName,
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const descriptionId = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className={cn("flex flex-col", className)}>
      {label && (
        <label htmlFor={fieldId} className="text-[13px] font-medium text-text-main mb-1.5">
          {label}
          {required && <span className="text-danger-ink ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={fieldId}
          aria-describedby={[describedBy, descriptionId].filter(Boolean).join(" ") || undefined}
          aria-invalid={error ? true : invalid}
          aria-required={required || undefined}
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={cn(
            "w-full h-8 px-3 pr-8 text-sm text-text-main",
            "bg-field border border-control-border rounded-md appearance-none",
            "focus:outline-none focus:border-primary-ink focus:shadow-[var(--shadow-focus)]",
            "transition-colors duration-150 ease-out disabled:opacity-50 disabled:cursor-not-allowed",
            error && "border-danger focus:border-danger focus:shadow-[var(--shadow-focus)]",
            selectClassName
          )}
          {...props}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="absolute inset-y-0 right-0 flex items-center pr-2.5 pointer-events-none text-text-muted">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">expand_more</span>
        </div>
      </div>
      {error && (
        <p id={descriptionId} className="mt-1.5 text-xs text-danger-ink flex items-center gap-1">
          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">error</span>
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={descriptionId} className="mt-1.5 text-xs text-text-muted">{hint}</p>
      )}
    </div>
  );
}
