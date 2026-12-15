"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";
import SegmentedControl from "@/shared/components/SegmentedControl";
import { fmtTime, fmtLatency } from "./UsageTable";

const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n || 0);
};

const columns = ["Model", "Requests", "In / Out", "Cached", "Avg latency", "Est. cost", "Last used"];

export default function TopModelsChart({ byModel }) {
  const [viewMode, setViewMode] = useState("tokens");

  const chartData = useMemo(() => {
    if (!byModel) return [];
    return Object.entries(byModel)
      .map(([key, data]) => ({
        ...data,
        key,
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode])
      .slice(0, 6);
  }, [byModel, viewMode]);

  const total = chartData.reduce((sum, item) => sum + item[viewMode], 0);

  return (
    <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold text-text-main">By model</h2>
        <SegmentedControl options={[{ value: "tokens", label: "Tokens" }, { value: "requests", label: "Requests" }]} value={viewMode} onChange={setViewMode} size="sm" />
      </div>

      {!chartData.length ? (
        <div className="py-6 text-text-muted text-sm">No model usage yet</div>
      ) : (
        <div role="region" aria-label="Usage by model" tabIndex={0} className="overflow-x-auto rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-ink">
          <table className="w-full min-w-[420px] text-xs tabular-nums">
            <thead className="text-xs uppercase tracking-wide text-text-muted">
              <tr className="border-b border-border">
                {columns.map((column, index) => (
                  <th key={column} scope="col" className={index ? "py-2 pl-2 text-right" : "py-2 pr-2 text-left"}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {chartData.map((row) => (
                <tr key={row.key} className="hover:bg-surface-2">
                  <th scope="row" className="py-3 pr-2 text-left font-mono font-medium text-primary-ink [overflow-wrap:anywhere]">
                    {row.rawModel || "Unknown"}
                    {row.provider && <span className="block text-[11px] font-normal text-text-muted">{row.provider}</span>}
                  </th>
                  <td className="py-3 pl-2 text-right">
                    {row.requests.toLocaleString()}
                    {viewMode === "requests" && <Share value={row.requests} total={total} />}
                  </td>
                  <td className="whitespace-nowrap py-3 pl-2 text-right">
                    {fmtTokens(row.promptTokens)} / {fmtTokens(row.completionTokens)}
                    {viewMode === "tokens" && <Share value={row.tokens} total={total} />}
                  </td>
                  <td className="py-3 pl-2 text-right">{fmtTokens(row.cachedTokens)}</td>
                  <td className="whitespace-nowrap py-3 pl-2 text-right">{fmtLatency(row.latencyMs / row.latencyCount)}</td>
                  <td className="py-3 pl-2 text-right">${(row.cost || 0).toFixed(2)}</td>
                  <td className="whitespace-nowrap py-3 pl-2 text-right text-text-muted">
                    {row.lastUsed ? (
                      <time dateTime={row.lastUsed} title={row.lastUsed}>
                        {row.lastUsed.length === 10 ? row.lastUsed : fmtTime(row.lastUsed)}
                      </time>
                    ) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Share({ value, total }) {
  return (
    <span className="block text-[11px] text-text-muted">
      <span className="sr-only">Share among shown models: </span>
      {((value / total) * 100).toFixed(1)}%
    </span>
  );
}

TopModelsChart.propTypes = {
  byModel: PropTypes.object,
};
