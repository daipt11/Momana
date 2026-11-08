"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/shared/utils/cn";
import Button from "./Button";
import Tooltip from "./Tooltip";

function getFocusableElements(dialog) {
  return [...dialog.querySelectorAll(
    'a[href], button, input, select, textarea, [tabindex], summary, [contenteditable="true"]'
  )].filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") &&
    !element.closest("[inert]") && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== "hidden");
}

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
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const titleId = useId();
  const sizes = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    full: "max-w-4xl",
  };

  useEffect(() => {
    if (!isOpen) return;
    const opener = openerRef.current || document.activeElement;
    openerRef.current = opener;
    const previousOverflow = document.body.style.overflow;
    const dialog = dialogRef.current;
    document.body.style.overflow = "hidden";
    if (!dialog.contains(document.activeElement)) {
      (getFocusableElements(dialog)[0] || dialog).focus();
    }
    return () => {
      document.body.style.overflow = previousOverflow;
      openerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, [isOpen]);

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === "Tab") {
      event.stopPropagation();
      const dialog = dialogRef.current;
      const focusable = getFocusableElements(dialog);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black/40 fade-in"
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
        onFocusCapture={(event) => {
          // React autofocus runs before effects, so retain the element it came from.
          if (!openerRef.current && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
            openerRef.current = event.relatedTarget;
          }
        }}
        className={cn(
          "relative w-full bg-surface",
          "border border-border",
          "rounded-[8px] shadow-[var(--shadow-elevated)]",
          "fade-in",
          sizes[size],
          className
        )}
      >
        {/* Header */}
        {(title || showTrafficLights) && (
          <div className="flex items-center justify-between p-5 border-b border-border">
            <div className="flex items-center">
              {/* Traffic lights — desktop only */}
              {showTrafficLights && (
                <div className="hidden md:flex items-center gap-2 mr-4">
                  <Tooltip text="Close" position="top" color="#FF5F56">
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close"
                      title="Close"
                      className="w-3.5 h-3.5 rounded-full bg-[#FF5F56] hover:brightness-90 transition-[filter] cursor-pointer flex items-center justify-center group/dot focus-visible:outline-none focus-visible:shadow-focus"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[11px] text-white opacity-0 group-hover/dot:opacity-100 transition-opacity leading-none">close</span>
                    </button>
                  </Tooltip>
                  <div className="w-3.5 h-3.5 rounded-full bg-[#3a3a3a]/20 dark:bg-white/15 cursor-not-allowed" />
                  <div className="w-3.5 h-3.5 rounded-full bg-[#3a3a3a]/20 dark:bg-white/15 cursor-not-allowed" />
                </div>
              )}
              {title && (
                <h2 id={titleId} className="text-[16px] font-semibold text-text-main leading-snug">{title}</h2>
              )}
            </div>
            {/* X button — mobile only */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="md:hidden p-1.5 rounded-[6px] text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors cursor-pointer focus-visible:outline-none focus-visible:shadow-focus"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 max-h-[calc(85vh-100px)] overflow-y-auto custom-scrollbar">{children}</div>

        {/* Footer */}
        {footer && (
          <div className="flex items-center justify-end gap-3 p-5 border-t border-border">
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
      <p className="text-text-muted">{message}</p>
    </Modal>
  );
}
