"use client";

import PropTypes from "prop-types";
import Link from "next/link";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function Sparkline({ values, label }) {
  if (!values || values.length < 2 || values.some((value) => !Number.isFinite(value))) return null;
  const max = values.reduce((highest, value) => Math.max(highest, value), 0);
  const points = values.map((value, i) => `${(i / (values.length - 1)) * 80},${25 - (max ? (value / max) * 22 : 0)}`).join(" ");

  return (
    <svg viewBox="0 0 80 28" role="img" aria-label={label} className="h-7 w-12 shrink-0 text-primary-ink sm:w-14">
      <title>{label}</title>
      <polygon points={`0,28 ${points} 80,28`} fill="currentColor" fillOpacity="0.13" />
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function OverviewCards({ stats, series }) {
  // Recent requests are a live sample, not an error total for the selected period.
  const recent = stats.recentRequests || [];
  const errors = recent.filter((request) => request.status && !["ok", "success", "pending"].includes(request.status.toLowerCase())).length;
  const recentBuckets = stats.last10Minutes || [];
  const tiles = [
    { label: "Requests", value: stats.totalRequests, values: series.map((bucket) => bucket.requests) },
    { label: "Input tokens", value: stats.totalPromptTokens, values: recentBuckets.map((bucket) => bucket.promptTokens), recentTrend: true },
    { label: "Output tokens", value: stats.totalCompletionTokens, values: recentBuckets.map((bucket) => bucket.completionTokens), recentTrend: true },
    { label: "Est. cost", value: stats.totalCost, values: series.map((bucket) => bucket.cost), cost: true },
    { label: "Cached tokens", value: stats.totalCachedTokens },
  ];

  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
      {tiles.map(({ label, value, values, recentTrend, cost }, index) => {
        const exact = cost ? fmtCost(value) : fmt(value);
        return (
          <div key={label} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-3 last:col-span-2 sm:p-4 lg:last:col-span-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-1 gap-y-0.5">
              <span className="text-xs font-medium text-text-muted sm:uppercase sm:tracking-wide">{label}</span>
              {recentTrend && values.length > 1 && <span className="text-[11px] text-text-muted">10 min trend</span>}
            </div>
            <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
              <span className="min-w-0 font-heading text-xl font-semibold tabular-nums text-text-main sm:text-2xl [overflow-wrap:anywhere]" title={exact}>
                {!cost && value >= 100000 ? compact.format(value) : exact}
              </span>
              <Sparkline values={values} label={`${label}, ${recentTrend ? "last 10 minutes" : "selected period"}`} />
            </div>
            {index === 0 && errors > 0 && (
              <Link href="/dashboard/usage?tab=details" className="text-xs text-danger-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]">
                {fmt(errors)} {errors === 1 ? "error" : "errors"} in last {fmt(recent.length)} requests
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
  series: PropTypes.array.isRequired,
};
