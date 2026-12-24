"use client";

import { useEffect, useRef } from "react";

// Shared so nested dialogs that unmount in one commit cannot leave the page locked.
let openDialogs = 0;
let overflowBeforeDialogs = "";

function getFocusableElements(dialog) {
  return [...dialog.querySelectorAll(
    'a[href], button, input, select, textarea, [tabindex], summary, [contenteditable="true"]'
  )].filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") &&
    !element.closest("[inert]") && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== "hidden");
}

export function useDialogFocus(isOpen, onClose) {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const opener = openerRef.current || document.activeElement;
    openerRef.current = opener;
    if (openDialogs++ === 0) overflowBeforeDialogs = document.body.style.overflow;
    const dialog = dialogRef.current;
    document.body.style.overflow = "hidden";
    if (!dialog.contains(document.activeElement)) {
      (getFocusableElements(dialog)[0] || dialog).focus();
    }
    return () => {
      if (--openDialogs === 0) document.body.style.overflow = overflowBeforeDialogs;
      openerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, [isOpen]);

  const handleKeyDown = (event) => {
    if (event.defaultPrevented) return;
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

  const handleFocusCapture = (event) => {
    // React autofocus runs before effects, so retain the element it came from.
    if (!openerRef.current && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
      openerRef.current = event.relatedTarget;
    }
  };

  return { dialogRef, handleKeyDown, handleFocusCapture };
}
