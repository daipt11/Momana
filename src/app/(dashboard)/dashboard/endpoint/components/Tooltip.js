"use client";

import PropTypes from "prop-types";

/** Inline tooltip */
export default function Tooltip({ text }) {
  return (
    <span className="relative group inline-flex items-center">
      <button
        type="button"
        aria-label={text}
        className="inline-flex items-center justify-center rounded-[4px] text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">help</span>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 z-50 w-64 rounded-[6px] border border-border bg-surface text-text-main text-xs px-2.5 py-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
      >
        {text}
      </span>
    </span>
  );
}

Tooltip.propTypes = {
  text: PropTypes.string.isRequired,
};
