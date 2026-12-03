"use client";

import { useState, useMemo, useEffect } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";
import SegmentedControl from "@/shared/components/SegmentedControl";
import { getProviderByAlias } from "@/shared/constants/providers";

const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n || 0);
};

export default function ProviderBarChart({ byProvider }) {
  const [viewMode, setViewMode] = useState("tokens");
  const [providerNames, setProviderNames] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/provider-nodes")
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (!cancelled && data) setProviderNames(Object.fromEntries((data.nodes || []).map((node) => [node.id, node.name])));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const chartData = useMemo(() => {
    if (!byProvider) return [];
    return Object.entries(byProvider)
      .map(([id, data]) => ({
        id,
        name: providerNames[id] || getProviderByAlias(id)?.name || data.name || id,
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode]);
  }, [byProvider, viewMode, providerNames]);

  const total = chartData.reduce((sum, row) => sum + row[viewMode], 0);
  const fmt = viewMode === "tokens" ? fmtTokens : String;
  const label = viewMode === "tokens" ? "Tokens" : "Requests";

  return (
    <Card padding="none" className="flex min-w-0 flex-col gap-4 self-start p-4 sm:p-6 w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold text-text-main">Usage by provider</h2>
        <SegmentedControl options={[{ value: "tokens", label: "Tokens" }, { value: "requests", label: "Requests" }]} value={viewMode} onChange={setViewMode} />
      </div>

      {!chartData.length ? (
        <div className="py-6 text-text-muted text-sm">No provider usage yet</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="py-2 text-left font-medium">Provider</th>
                <th className="py-2 text-right font-medium">{label}</th>
                <th className="py-2 pl-4 text-right font-medium">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {chartData.map((row) => (
                <tr key={row.id} className="hover:bg-surface-2 transition-colors">
                  <td className={`py-3 pr-4 ${row.name === row.id ? "font-mono" : "font-medium"}`} title={row.id}>
                    <span className="block max-w-[180px] truncate sm:max-w-[260px]">{row.name}</span>
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">{fmt(row[viewMode])}</td>
                  <td className="py-3 pl-4 text-right text-text-muted">
                    {((row[viewMode] / total) * 100).toFixed(1)}%
                    <div aria-hidden="true" className="mt-1 h-1.5 min-w-12 rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(row[viewMode] / total) * 100}%` }} />
                    </div>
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

ProviderBarChart.propTypes = {
  byProvider: PropTypes.object,
};
