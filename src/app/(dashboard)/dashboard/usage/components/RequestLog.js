"use client";

import { useState, useEffect, useCallback } from "react";
import Card from "@/shared/components/Card";
import Badge from "@/shared/components/Badge";
import { getProviderByAlias } from "@/shared/constants/providers";
import { fmtLatency } from "./UsageTable";

export default function RequestLog({ onViewAll }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [nodeNames, setNodeNames] = useState({});

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch("/api/usage/request-logs");
      if (res.ok) setLogs(await res.json());
    } catch (error) {
      console.error("Failed to fetch logs:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { queueMicrotask(fetchLogs); }, [fetchLogs]);

  // Custom providers are logged by node id; their names live in provider-nodes
  useEffect(() => {
    fetch("/api/provider-nodes")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setNodeNames(Object.fromEntries((data?.nodes || []).map((n) => [n.id.toLowerCase(), n.name]))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchLogs, 3000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  const preview = Boolean(onViewAll);
  const rows = preview ? logs.slice(0, 6) : logs;

  return (
    <Card padding="none" className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div>
          <h2 className="font-heading text-xl font-semibold">{preview ? "Recent requests" : "Request logs"}</h2>
          {preview && <p className="mt-1 text-sm text-text-muted">Latest gateway requests across all providers and periods</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={autoRefresh}
            onClick={() => setAutoRefresh(!autoRefresh)}
            className="flex items-center gap-3 rounded-brand text-[13px] text-text-muted transition-colors hover:text-text-main focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
          >
            Auto refresh (3s)
            <span aria-hidden="true" className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${autoRefresh ? "bg-brand-500" : "bg-surface-3"}`}>
              <span className={`size-4 rounded-full bg-surface transition-transform motion-reduce:transition-none ${autoRefresh ? "translate-x-4" : ""}`} />
            </span>
          </button>
          {preview && (
            <button type="button" onClick={onViewAll} className="rounded-brand px-2 text-sm font-medium text-primary-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]">
              View all logs
            </button>
          )}
        </div>
      </div>

      <div role="region" aria-label={preview ? "Recent requests table" : "Request logs table"} tabIndex={0} className="max-h-[600px] overflow-auto px-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-ink sm:px-6">
          {loading && !logs.length ? (
            <div className="py-8 text-center text-sm text-text-muted">Loading logs...</div>
          ) : !logs.length ? (
            <div className="py-8 text-center text-sm text-text-muted">No logs recorded yet.</div>
          ) : (
            <table className="w-full whitespace-nowrap text-left text-sm tabular-nums">
              <thead className="sticky top-0 z-10 bg-field text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="py-3 pr-4">{preview ? "Time" : "Timestamp"}</th>
                  <th className="py-3 pr-4">Model</th>
                  <th className="py-3 pr-4">Provider</th>
                  <th className="py-3 pr-4">Account</th>
                  {preview ? <th className="py-3 pl-4 text-right">Tokens (In / Out)</th> : (
                    <>
                      <th className="py-3 pl-4 text-right">Input</th>
                      <th className="py-3 pl-4 text-right">Output</th>
                    </>
                  )}
                  <th className="py-3 pl-4 text-right">Latency</th>
                  <th className="py-3 pl-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {rows.map((log, index) => {
                  const parts = log.split(" | ");
                  if (parts.length < 7) return null;
                  const status = parts[6].toLowerCase();
                  const success = status === "ok" || status === "success";
                  const failed = status.includes("failed") || status.includes("error");
                  const pending = status.includes("pending");
                  const badge = success ? "success" : preview && /^429\b/.test(status) ? "warning"
                    : failed || (preview && /^[45]\d{2}\b/.test(status)) ? "danger" : "neutral";
                  const label = preview ? (success ? "OK" : parts[6])
                    : success ? "Success" : failed ? "Failed" : pending ? "Pending" : parts[6];
                  const providerId = parts[2].toLowerCase();
                  const provider = nodeNames[providerId] || getProviderByAlias(providerId)?.name;
                  return (
                    <tr key={index} className="transition-colors hover:bg-surface-2">
                      <td className="py-3 pr-4 text-[13px] text-text-muted" title={preview ? parts[0] : undefined}>{preview ? parts[0].split(" ").at(-1) : parts[0]}</td>
                      <td className="max-w-[240px] truncate py-3 pr-4 font-mono text-[13px] text-primary-ink" title={parts[1]}>{parts[1]}</td>
                      <td className="max-w-[180px] truncate py-3 pr-4 text-[13px]" title={providerId}>
                        <span className={provider ? "" : "font-mono"}>{provider || providerId}</span>
                      </td>
                      <td className="max-w-[160px] truncate py-3 pr-4 text-text-muted" title={parts[3]}>{parts[3]}</td>
                      {preview ? <td className="py-3 pl-4 text-right">{parts[4]} / {parts[5]}</td> : (
                        <>
                          <td className="py-3 pl-4 text-right">{parts[4]}</td>
                          <td className="py-3 pl-4 text-right">{parts[5]}</td>
                        </>
                      )}
                      <td className="py-3 pl-4 text-right text-text-muted">{fmtLatency(Number(parts[7]))}</td>
                      <td className="py-3 pl-4 text-right">
                        <Badge variant={badge}>{label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
      {!preview && <p className="p-4 text-xs text-text-muted sm:px-6">Logs are loaded from the request history database.</p>}
    </Card>
  );
}
