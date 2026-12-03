"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";
import SegmentedControl from "@/shared/components/SegmentedControl";

const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n || 0);
};

const truncate = (s, max = 22) => (s && s.length > max ? s.slice(0, max) + "…" : s || "");

export default function TopModelsChart({ byModel }) {
  const [viewMode, setViewMode] = useState("tokens");

  const chartData = useMemo(() => {
    if (!byModel) return [];
    return Object.values(byModel)
      .map((data) => ({
        name: truncate(data.rawModel || "Unknown"),
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode])
      .slice(0, 5);
  }, [byModel, viewMode]);

  const fmt = viewMode === "tokens" ? fmtTokens : String;
  const label = viewMode === "tokens" ? "Tokens" : "Requests";

  return (
    <Card padding="none" className="flex min-w-0 flex-col gap-4 self-start w-full p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold text-text-main">Top models</h2>
        <SegmentedControl options={[{ value: "tokens", label: "Tokens" }, { value: "requests", label: "Requests" }]} value={viewMode} onChange={setViewMode} />
      </div>

      {!chartData.length ? (
        <div className="py-6 text-text-muted text-sm">No model usage yet</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="py-2 text-left font-medium">Model</th>
                <th className="py-2 text-right font-medium">{label}</th>
                <th className="py-2 pl-4 text-right font-medium">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {chartData.map((row) => (
                <tr key={row.name} className="hover:bg-surface-2">
                  <td className="py-3 pr-4 font-mono text-[13px] text-primary-ink">{row.name}</td>
                  <td className="py-3 text-right">{fmt(row[viewMode])}</td>
                  <td className="py-3 pl-4 text-right text-text-muted">
                    {((row[viewMode] / chartData.reduce((total, item) => total + item[viewMode], 0)) * 100).toFixed(1)}%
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

TopModelsChart.propTypes = {
  byModel: PropTypes.object,
};
