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
    <div className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-5 border-b border-border-subtle pb-6 lg:grid-cols-[1.4fr_repeat(4,minmax(0,1fr))]">
      <div className="col-span-2 flex min-w-0 flex-col gap-1 lg:col-span-1">
        <span className="text-text-muted text-[13px]">Total requests</span>
        <span className="w-full truncate text-[32px] leading-10 font-normal tabular-nums text-text-main" title={fmt(stats.totalRequests)}>{fmt(stats.totalRequests)}</span>
        {errors > 0 && (
          <Link href="/dashboard/usage?tab=details" className="mt-1 text-[13px] leading-5 text-danger underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]">
            {fmt(errors)} {errors === 1 ? "error" : "errors"} in last {fmt(recent.length)} requests
            <span aria-hidden="true" className="material-symbols-outlined ml-1 align-middle text-[16px]">arrow_forward</span>
          </Link>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-text-muted text-[13px]">Input tokens</span>
        <span className="w-full truncate text-[24px] leading-9 font-normal tabular-nums text-text-main" title={fmt(stats.totalPromptTokens)}>{fmt(stats.totalPromptTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-text-muted text-[13px]">Cached tokens</span>
        <span className="w-full truncate text-[24px] leading-9 font-normal tabular-nums text-text-main" title={fmt(stats.totalCachedTokens)}>{fmt(stats.totalCachedTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-text-muted text-[13px]">Output tokens</span>
        <span className="w-full truncate text-[24px] leading-9 font-normal tabular-nums text-text-main" title={fmt(stats.totalCompletionTokens)}>{fmt(stats.totalCompletionTokens)}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-text-muted text-[13px]">Est. cost</span>
        <span className="w-full truncate text-[24px] leading-9 font-normal tabular-nums text-text-main" title={`~${fmtCost(stats.totalCost)}`}>~{fmtCost(stats.totalCost)}</span>
        <span className="text-xs text-text-muted">Estimated, not actual billing</span>
      </div>
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
