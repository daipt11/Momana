"use client";

import PropTypes from "prop-types";

/** Reusable endpoint row component */
export default function EndpointRow({ label, url, copyId, copied, onCopy, actions }) {
  const isCopied = copied === copyId;
  return (
    <div className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-center sm:gap-4 first:pt-0 last:pb-0">
      <span className="w-[120px] shrink-0 text-[13px] text-text-muted">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <code className="min-w-0 truncate font-mono text-sm text-text-main select-all">
          {url}
        </code>
        <button
          type="button"
          aria-label={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
          title={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
          onClick={() => onCopy(url, copyId)}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-[6px] text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
        >
          <span
            aria-hidden="true"
            className={`material-symbols-outlined text-[16px] ${isCopied ? "text-success" : ""}`}
          >
            {isCopied ? "check" : "content_copy"}
          </span>
        </button>
        {actions}
      </div>
    </div>
  );
}

EndpointRow.propTypes = {
  label: PropTypes.string.isRequired,
  url: PropTypes.string.isRequired,
  copyId: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  badge: PropTypes.string,
  actions: PropTypes.node,
};
