"use client";

import PropTypes from "prop-types";
import Link from "next/link";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats }) {
  // Recent requests are a live sample, not an error total for the selected period.
  const recent = stats.recentRequests || [];
  const errors = recent.filter((request) => request.status && !["ok", "success", "pending"].includes(request.status.toLowerCase())).length;

  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-5">
      <div className="col-span-2 flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4 xl:col-span-1">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Total requests</span>
        <span className="w-full break-words font-heading text-2xl font-semibold tabular-nums text-text-main sm:text-3xl" title={fmt(stats.totalRequests)}>{fmt(stats.totalRequests)}</span>
        {errors > 0 && (
          <Link href="/dashboard/usage?tab=details" className="mt-1 text-[13px] leading-5 text-danger underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]">
            {fmt(errors)} {errors === 1 ? "error" : "errors"} in last {fmt(recent.length)} requests
            <span aria-hidden="true" className="material-symbols-outlined ml-1 align-middle text-[16px]">arrow_forward</span>
          </Link>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Input tokens</span>
        <span className="w-full break-words font-heading text-xl font-semibold tabular-nums text-text-main sm:text-2xl" title={fmt(stats.totalPromptTokens)}>{fmt(stats.totalPromptTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Cached tokens</span>
        <span className="w-full break-words font-heading text-xl font-semibold tabular-nums text-text-main sm:text-2xl" title={fmt(stats.totalCachedTokens)}>{fmt(stats.totalCachedTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Output tokens</span>
        <span className="w-full break-words font-heading text-xl font-semibold tabular-nums text-text-main sm:text-2xl" title={fmt(stats.totalCompletionTokens)}>{fmt(stats.totalCompletionTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Est. cost</span>
        <span className="w-full break-words font-heading text-xl font-semibold tabular-nums text-text-main sm:text-2xl" title={`~${fmtCost(stats.totalCost)}`}>~{fmtCost(stats.totalCost)}</span>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
