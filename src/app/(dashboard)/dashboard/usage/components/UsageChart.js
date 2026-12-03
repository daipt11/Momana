"use client";

import { useState, useEffect, useCallback, useId } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Card from "@/shared/components/Card";
import SegmentedControl from "@/shared/components/SegmentedControl";
import OverviewCards from "./OverviewCards";

const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n || 0);
};

const fmtCost = (n) => `$${(n || 0).toFixed(4)}`;
const fmtRequests = (n) => String(n || 0);

const VIEW_MODES = [
  { value: "tokens", label: "Tokens" },
  { value: "requests", label: "Requests" },
  { value: "cost", label: "Cost" },
];

const VIEW_CONFIG = {
  tokens:   { dataKey: "tokens",   color: "var(--color-primary-ink)",   formatter: fmtTokens,   label: "Tokens" },
  requests: { dataKey: "requests", color: "var(--color-text-subtle)", formatter: fmtRequests, label: "Requests" },
  cost:     { dataKey: "cost",     color: "var(--color-primary-ink)",     formatter: fmtCost,     label: "Cost" },
};

export default function UsageChart({ period = "7d", stats }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("tokens");
  const gradientId = useId();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/usage/chart?period=${period}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (e) {
      console.error("Failed to fetch chart data:", e);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) fetchData(); });
    return () => { active = false; };
  }, [fetchData]);

  const cfg = VIEW_CONFIG[viewMode];
  const hasData = data.some((d) => (d[cfg.dataKey] || 0) > 0);

  return (
    <>
      <OverviewCards stats={stats} series={loading ? [] : data} />
      <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-semibold text-text-main">{cfg.label} over time</h2>
            <p className="mt-1 text-sm text-text-muted">{viewMode === "tokens" ? "Combined input and output across all providers" : "Across all providers in the selected period"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 text-xs text-text-muted">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: cfg.color }} />
              {viewMode === "tokens" ? "Total tokens" : cfg.label}
            </span>
            <SegmentedControl options={VIEW_MODES} value={viewMode} onChange={setViewMode} />
          </div>
        </div>

        {loading || !hasData ? (
          <div className="flex h-48 items-center justify-center text-sm text-text-muted sm:h-64">
            {loading ? "Loading..." : "No usage recorded for this period"}
          </div>
        ) : (
          <div className="h-48 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={cfg.color} stopOpacity={0.27} />
                    <stop offset="100%" stopColor={cfg.color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-border)" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickCount={4}
                  tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={cfg.formatter}
                  width={50}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                  formatter={(value) => [cfg.formatter(value), cfg.label]}
                />
                <Area
                  type="monotone"
                  dataKey={cfg.dataKey}
                  stroke={cfg.color}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  fillOpacity={1}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
  stats: PropTypes.object.isRequired,
};
