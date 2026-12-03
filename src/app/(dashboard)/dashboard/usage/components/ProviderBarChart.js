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

  return (
    <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold text-text-main">By provider</h2>
        <SegmentedControl options={[{ value: "tokens", label: "Tokens" }, { value: "requests", label: "Requests" }]} value={viewMode} onChange={setViewMode} size="sm" />
      </div>

      {!chartData.length ? (
        <div className="py-6 text-text-muted text-sm">No provider usage yet</div>
      ) : (
        <ul className="space-y-3 text-sm tabular-nums">
          {chartData.map((row) => {
            const share = (row[viewMode] / total) * 100;
            return (
              <li key={row.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words font-medium" title={row.id}>{row.name}</span>
                  <span className="text-xs text-text-muted">
                    {fmtTokens(row.tokens)} tokens <span aria-hidden="true">&middot;</span> {row.requests.toLocaleString()} req.
                  </span>
                </div>
                <div
                  role="meter"
                  aria-label={`${row.name} share of ${viewMode}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Number(share.toFixed(1))}
                  title={`${share.toFixed(1)}% of ${viewMode}`}
                  className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3"
                >
                  <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

ProviderBarChart.propTypes = {
  byProvider: PropTypes.object,
};
