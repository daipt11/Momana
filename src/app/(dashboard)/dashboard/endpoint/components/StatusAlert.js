"use client";

import PropTypes from "prop-types";

/** Reusable status alert */
export default function StatusAlert({ status, className = "" }) {
  const renderMessage = (msg) => {
    const parts = msg.split(/(https?:\/\/[^\s]+)/g);
    return parts.map((part, i) =>
      /^https?:\/\//.test(part)
        ? <a key={i} href={part} target="_blank" rel="noreferrer" className="underline"><code className="font-mono text-xs">{part}</code></a>
        : part
    );
  };

  return (
    <div className={`flex items-start gap-2 p-3 rounded-[6px] border border-border text-sm text-text-main ${className}`}>
      <span aria-hidden="true" className={`mt-1.5 size-1.5 shrink-0 rounded-full ${status.type === "success" ? "bg-success" : status.type === "warning" ? "bg-warning" : status.type === "info" ? "bg-info" : "bg-danger"}`} />
      {renderMessage(status.message)}
    </div>
  );
}

StatusAlert.propTypes = {
  status: PropTypes.shape({
    type: PropTypes.string,
    message: PropTypes.string.isRequired,
  }).isRequired,
  className: PropTypes.string,
};
