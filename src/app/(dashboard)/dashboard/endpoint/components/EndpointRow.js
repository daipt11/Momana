"use client";

import PropTypes from "prop-types";

/** Reusable endpoint row component */
export default function EndpointRow({ label, url, copyId, copied, onCopy, actions }) {
  const isCopied = copied === copyId;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface-2 p-4">
      <span className="shrink-0 text-sm font-medium text-text-main">
        {label}
      </span>
      <div className="flex min-w-0 items-center gap-1 rounded-lg bg-field p-2">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-sm text-primary-ink select-all">
          {url}
        </code>
        <button
          type="button"
          aria-label={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
          title={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
          onClick={() => onCopy(url, copyId)}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-muted hover:bg-surface-3 hover:text-text-main transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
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
