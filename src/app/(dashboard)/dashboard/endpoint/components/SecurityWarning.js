"use client";

import PropTypes from "prop-types";

/** Security warning banner with optional action link */
export default function SecurityWarning({ message, action }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2 rounded-[6px] border border-warning/35 text-text-main">
      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-warning shrink-0">
        warning
      </span>
      <p className="text-xs text-text-muted flex-1">{message}</p>
      {action && (
        <a
          href={action.href}
          className="text-xs font-medium text-text-main underline underline-offset-2 shrink-0 hover:text-brand-500 transition-colors rounded-[4px] focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
          onClick={action.href.startsWith("#") ? (e) => {
            e.preventDefault();
            document.getElementById(action.href.slice(1))?.scrollIntoView({ behavior: "smooth" });
          } : undefined}
        >
          {action.label}
        </a>
      )}
    </div>
  );
}

SecurityWarning.propTypes = {
  message: PropTypes.string.isRequired,
  action: PropTypes.shape({
    label: PropTypes.string.isRequired,
    href: PropTypes.string.isRequired,
  }),
};
