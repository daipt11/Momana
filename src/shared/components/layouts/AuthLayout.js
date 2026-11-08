"use client";

import PropTypes from "prop-types";
import ThemeToggle from "../ThemeToggle";

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-dvh flex flex-col relative bg-bg text-text-main">
      {/* Theme toggle */}
      <div className="absolute top-6 right-6 z-20">
        <ThemeToggle className="!size-8 !rounded-brand focus-visible:outline-none focus-visible:shadow-focus [&_.material-symbols-outlined]:!text-[18px]" />
      </div>

      {/* Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 py-20 w-full">
        <div className="w-full max-w-md rounded-brand-lg border border-border bg-surface p-6">
          {children}
        </div>
      </main>
    </div>
  );
}

AuthLayout.propTypes = {
  children: PropTypes.node.isRequired,
};

