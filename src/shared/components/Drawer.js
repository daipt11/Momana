"use client";

import { useId } from "react";
import { useDialogFocus } from "@/shared/hooks/useDialogFocus";
import { cn } from "@/shared/utils/cn";

export default function Drawer({
  isOpen,
  onClose,
  title,
  children,
  width = "md",
  className
}) {
  const { dialogRef, handleKeyDown, handleFocusCapture } = useDialogFocus(isOpen, onClose);
  const titleId = useId();
  const widths = {
    sm: "w-[400px]",
    md: "w-[500px]",
    lg: "w-[600px]",
    xl: "w-[800px]",
    full: "w-full",
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black/50 fade-in cursor-pointer"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer panel */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Dialog"}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onFocusCapture={handleFocusCapture}
        className={cn(
        "absolute right-0 top-0 h-full max-w-full bg-surface flex flex-col sm:rounded-l-xl",
        "shadow-[var(--shadow-elevated)]",
        "slide-in-right",
        "border-l border-border",
        widths[width] || widths.md,
        className
      )}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-3">
            {title && (
              <h2 id={titleId} className="font-heading text-xl font-semibold text-text-main leading-snug">{title}</h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-md text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors cursor-pointer focus-visible:outline-none focus-visible:shadow-focus"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          {children}
        </div>
      </div>
    </div>
  );
}
