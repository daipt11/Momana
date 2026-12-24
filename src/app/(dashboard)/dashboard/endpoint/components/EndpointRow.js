"use client";

import PropTypes from "prop-types";

export default function EndpointRow({ label, url, copyId, copied, onCopy, action }) {
  const isCopied = copied === copyId;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-field p-2 pl-3">
      <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-lg text-primary-ink">link</span>
      {url ? (
        <>
          <code className="min-w-0 flex-1 select-all whitespace-nowrap font-mono text-sm text-primary-ink overflow-x-auto" tabIndex={0}>
            {url}
          </code>
          <button
            type="button"
            aria-label={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
            title={isCopied ? "Copied" : `Copy ${label} endpoint URL`}
            onClick={() => onCopy(url, copyId)}
            className="inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg bg-surface-2 px-2 text-xs text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus"
          >
            <span
              aria-hidden="true"
              className={`material-symbols-outlined text-[16px] ${isCopied ? "text-success" : ""}`}
            >
              {isCopied ? "check" : "content_copy"}
            </span>
            <span className="hidden @min-[31rem]:inline">{isCopied ? "Copied" : "Copy"}</span>
          </button>
        </>
      ) : action ? (
        <>
          <span className="min-w-0 flex-1 py-2 text-sm text-text-muted">{label} is not enabled.</span>
          {action}
        </>
      ) : (
        <span className="py-2 text-sm text-text-muted">{label} URL is not available yet.</span>
      )}
    </div>
  );
}

EndpointRow.propTypes = {
  label: PropTypes.string.isRequired,
  url: PropTypes.string.isRequired,
  copyId: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  action: PropTypes.node,
};
