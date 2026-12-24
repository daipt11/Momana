"use client";

import { useId } from "react";
import { useDialogFocus } from "@/shared/hooks/useDialogFocus";
import { cn } from "@/shared/utils/cn";
import Button from "./Button";
import Tooltip from "./Tooltip";

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = "md",
  closeOnOverlay = true,
  showTrafficLights = true,
  className,
}) {
  const { dialogRef, handleKeyDown, handleFocusCapture } = useDialogFocus(isOpen, onClose);
  const titleId = useId();
  const sizes = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    full: "max-w-4xl",
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black/50 fade-in"
        onClick={closeOnOverlay ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Modal content */}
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
          "relative w-full bg-surface",
          "border border-border",
          "rounded-xl shadow-[var(--shadow-elevated)]",
          "fade-in",
          sizes[size],
          className
        )}
      >
        {/* Header */}
        {(title || showTrafficLights) && (
          <div className="flex items-center justify-between p-4 border-b border-border">
            <div className="flex items-center">
              {/* Traffic lights — desktop only */}
              {showTrafficLights && (
                <div className="hidden md:flex items-center gap-2 mr-4">
                  <Tooltip text="Close" position="top">
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close"
                      title="Close"
                      className="w-3.5 h-3.5 rounded-full bg-danger hover:brightness-90 transition-[filter] cursor-pointer flex items-center justify-center group/dot focus-visible:outline-none focus-visible:shadow-focus"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[11px] text-on-danger opacity-0 group-hover/dot:opacity-100 transition-opacity leading-none">close</span>
                    </button>
                  </Tooltip>
                  <div className="w-3.5 h-3.5 rounded-full bg-surface-3 cursor-not-allowed" />
                  <div className="w-3.5 h-3.5 rounded-full bg-surface-3 cursor-not-allowed" />
                </div>
              )}
              {title && (
                <h2 id={titleId} className="font-heading text-xl font-semibold text-text-main leading-snug">{title}</h2>
              )}
            </div>
            {/* X button — mobile only */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="md:hidden p-1.5 rounded-md text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors cursor-pointer focus-visible:outline-none focus-visible:shadow-focus"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 max-h-[calc(85vh-100px)] overflow-y-auto custom-scrollbar">{children}</div>

        {/* Footer */}
        {footer && (
          <div className="flex items-center justify-end gap-3 p-4 border-t border-border">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirm",
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger",
  loading = false,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            {cancelText}
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="whitespace-pre-line text-text-muted">{message}</p>
    </Modal>
  );
}
