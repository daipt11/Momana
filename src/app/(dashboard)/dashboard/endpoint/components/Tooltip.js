"use client";

import PropTypes from "prop-types";

/** Inline tooltip */
export default function Tooltip({ text }) {
  return (
    <span className="group inline-flex items-center">
      <button
        type="button"
        aria-label={text}
        className="inline-flex items-center justify-center rounded-[4px] text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">help</span>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute inset-x-4 bottom-full z-50 mb-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

Tooltip.propTypes = {
  text: PropTypes.string.isRequired,
};
