"use client";

import PropTypes from "prop-types";

/** Security warning banner with optional action link */
export default function SecurityWarning({ message, action }) {
  return (
    <div className="flex flex-wrap items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-4 text-text-main">
      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-warning shrink-0">
        warning
      </span>
      <p className="min-w-[9rem] flex-1 text-sm text-text-main">{message}</p>
      {action && (
        <a
          href={action.href}
          className="text-sm font-semibold text-warning underline underline-offset-2 shrink-0 hover:text-text-main transition-colors rounded-[4px] focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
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
