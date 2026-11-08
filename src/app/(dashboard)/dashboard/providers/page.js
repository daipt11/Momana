"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import {
  CardSkeleton,
  Badge,
  Button,
  Toggle,
} from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import { getAddedModelCount } from "./addedModelCount";
import { getAddedProviders, getMediaHref, groupByKind } from "./addedProviders";
import Link from "next/link";
import { getErrorCode, getRelativeTime } from "@/shared/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import AddProviderModal from "./components/AddProviderModal";

function getStatusDisplay(connected, error, errorCode, allDisabled, noAuth) {
  if (allDisabled) {
    return (
      <Badge className="text-xs" variant="default" size="md">
        Disabled
      </Badge>
    );
  }
  if (noAuth) {
    return (
      <Badge className="text-xs" variant="success" size="md" dot>
        Connected
      </Badge>
    );
  }
  const parts = [];
  if (connected > 0) {
    parts.push(
      <Badge className="text-xs" key="connected" variant="success" size="md" dot>
        {connected > 1 ? `${connected} Connected` : "Connected"}
      </Badge>,
    );
  }
  if (error > 0) {
    const errBase = error > 1 ? `${error} Error` : "Error";
    const errText = errorCode ? `${errBase} (${errorCode})` : errBase;
    parts.push(
      <Badge className="text-xs" key="error" variant="error" size="md" dot>
        {errText}
      </Badge>,
    );
  }
  if (parts.length === 0) {
    return (
      <Badge className="text-xs" variant="default" size="md">
        Not tested
      </Badge>
    );
  }
  return parts;
}

function getConnectionErrorTag(connection) {
  if (!connection) return null;

  const explicitType = connection.lastErrorType;
  if (explicitType === "runtime_error") return "RUNTIME";
  if (
    explicitType === "upstream_auth_error" ||
    explicitType === "auth_missing" ||
    explicitType === "token_refresh_failed" ||
    explicitType === "token_expired"
  )
    return "AUTH";
  if (explicitType === "upstream_rate_limited") return "429";
  if (explicitType === "upstream_unavailable") return "5XX";
  if (explicitType === "network_error") return "NET";

  const numericCode = Number(connection.errorCode);
  if (Number.isFinite(numericCode) && numericCode >= 400)
    return String(numericCode);

  const fromMessage = getErrorCode(connection.lastError);
  if (fromMessage === "401" || fromMessage === "403") return "AUTH";
  if (fromMessage && fromMessage !== "ERR") return fromMessage;

  const msg = (connection.lastError || "").toLowerCase();
  if (
    msg.includes("runtime") ||
    msg.includes("not runnable") ||
    msg.includes("not installed")
  )
    return "RUNTIME";
  if (
    msg.includes("invalid api key") ||
    msg.includes("token invalid") ||
    msg.includes("revoked") ||
    msg.includes("unauthorized")
  )
    return "AUTH";

  return "ERR";
}

export default function ProvidersPage() {
  const [connections, setConnections] = useState([]);
  const [providerNodes, setProviderNodes] = useState([]);
  const [modelData, setModelData] = useState({});
  const [loading, setLoading] = useState(true);
  const [showAddProvider, setShowAddProvider] = useState(false);
  const [testingMode, setTestingMode] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const notify = useNotificationStore();
  const searchQuery = useHeaderSearchStore((s) => s.query);
  const registerSearch = useHeaderSearchStore((s) => s.register);
  const unregisterSearch = useHeaderSearchStore((s) => s.unregister);

  useEffect(() => {
    registerSearch("Search providers...");
    return () => unregisterSearch();
  }, [registerSearch, unregisterSearch]);

  const matchSearch = (name) => {
    if (!searchQuery.trim()) return true;
    if (!name) return false;
    return name.toLowerCase().includes(searchQuery.trim().toLowerCase());
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [connectionsRes, nodesRes, customRes, aliasesRes, disabledRes] = await Promise.all([
          fetch("/api/providers"),
          fetch("/api/provider-nodes"),
          fetch("/api/models/custom", { cache: "no-store" }),
          fetch("/api/models/alias", { cache: "no-store" }),
          fetch("/api/models/disabled", { cache: "no-store" }),
        ]);
        const connectionsData = await connectionsRes.json();
        const nodesData = await nodesRes.json();
        if (connectionsRes.ok)
          setConnections(connectionsData.connections || []);
        if (nodesRes.ok) setProviderNodes(nodesData.nodes || []);
        if (customRes.ok && aliasesRes.ok && disabledRes.ok) {
          const [customData, aliasesData, disabledData] = await Promise.all([
            customRes.json(), aliasesRes.json(), disabledRes.json(),
          ]);
          setModelData({ customModels: customData.models, modelAliases: aliasesData.aliases, disabled: disabledData.disabled });
        }
      } catch (error) {
        console.log("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const getProviderStats = (providerId, kind = "llm") => {
    const providerConnections = connections.filter(
      (c) => c.provider === providerId,
    );

    const getEffectiveStatus = (conn) => {
      const isCooldown = Object.entries(conn).some(
        ([k, v]) =>
          k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now(),
      );
      return conn.testStatus === "unavailable" && !isCooldown
        ? "active"
        : conn.testStatus;
    };

    const connected = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return status === "active" || status === "success";
    }).length;

    const errorConns = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return (
        status === "error" || status === "expired" || status === "unavailable"
      );
    });

    const error = errorConns.length;
    const total = providerConnections.length;
    const allDisabled =
      total > 0 && providerConnections.every((c) => c.isActive === false);

    const latestError = errorConns.sort(
      (a, b) => new Date(b.lastErrorAt || 0) - new Date(a.lastErrorAt || 0),
    )[0];
    const errorCode = latestError ? getConnectionErrorTag(latestError) : null;
    const errorTime = latestError?.lastErrorAt
      ? getRelativeTime(latestError.lastErrorAt)
      : null;

    const modelCount = getAddedModelCount({
      ...modelData, providerId, kind,
      providerNode: providerNodes.find((node) => node.id === providerId),
    });

    return {
      connected,
      error,
      total,
      errorCode,
      errorTime,
      allDisabled,
      modelCount,
    };
  };

  const handleToggleProvider = async (providerId, newActive) => {
    const matches = (c) => c.provider === providerId;
    const providerConns = connections.filter(matches);
    setConnections((prev) =>
      prev.map((c) => (matches(c) ? { ...c, isActive: newActive } : c)),
    );
    await Promise.allSettled(
      providerConns.map((c) =>
        fetch(`/api/providers/${c.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: newActive }),
        }),
      ),
    );
  };

  const handleBatchTest = async (mode, providerId = null) => {
    if (testingMode) return;
    setTestingMode(mode === "provider" ? providerId : mode);
    setTestResults(null);
    try {
      const res = await fetch("/api/providers/test-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, providerId }),
      });
      const data = await res.json();
      setTestResults(data);
      if (data.summary) {
        const { passed, failed, total } = data.summary;
        if (failed === 0) notify.success(`All ${total} tests passed`);
        else notify.warning(`${passed}/${total} passed, ${failed} failed`);
      }
    } catch (error) {
      setTestResults({ error: "Test request failed" });
      notify.error("Provider test failed");
    } finally {
      setTestingMode(null);
    }
  };

  const addedProviders = getAddedProviders(AI_PROVIDERS, connections, providerNodes);
  const visibleProviders = addedProviders.filter(p => matchSearch(p.name));

  const allStats = visibleProviders.map((p) => getProviderStats(p.id));
  const totalAccounts = allStats.reduce((sum, s) => sum + s.total, 0);
  const providersWithError = allStats.filter((s) => s.error > 0 && !s.allDisabled).length;
  const connectedProviders = allStats.filter((s) => s.connected > 0 && !s.allDisabled).length;

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <span className="font-medium text-text-main tabular-nums">
            {visibleProviders.length} provider{visibleProviders.length === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {totalAccounts} account{totalAccounts === 1 ? "" : "s"}
          </span>
          {connectedProviders > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-success tabular-nums">
                {connectedProviders} connected
              </span>
            </>
          )}
          {providersWithError > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-danger font-medium tabular-nums">
                {providersWithError} with error{providersWithError === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" disabled={!!testingMode || connections.length === 0} onClick={() => handleBatchTest("all")}>
            {testingMode ? "Testing..." : "Test all"}
          </Button>
          <Button icon="add" onClick={() => setShowAddProvider(true)}>Add provider</Button>
        </div>
      </div>
      {addedProviders.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center">
          <p className="mb-4 text-sm text-text-muted">No providers added yet.</p>
          <Button variant="secondary" onClick={() => setShowAddProvider(true)}>Add provider</Button>
        </div>
      ) : visibleProviders.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-8 text-center">
          <p className="text-sm text-text-muted">No providers match your search.</p>
        </div>
      ) : (
        groupByKind(visibleProviders).map(group => (
          <section key={group.id} className="flex flex-col gap-2.5">
            <h2 className="text-xs font-medium text-text-muted px-1">
              {group.label} <span className="tabular-nums">({group.providers.length})</span>
            </h2>
            <div className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border bg-surface overflow-hidden">
              {group.providers.map(provider => (
                <ProviderCard
                  key={provider.id}
                  providerId={provider.id}
                  provider={provider}
                  href={group.id === "llm" ? `/dashboard/providers/${provider.id}` : getMediaHref(group.id, provider.id)}
                  stats={getProviderStats(provider.id, group.id)}
                  onToggle={active => handleToggleProvider(provider.id, active)}
                />
              ))}
            </div>
          </section>
        ))
      )}
      {showAddProvider && <AddProviderModal connections={connections} onClose={() => setShowAddProvider(false)} onCreated={node => {
        setProviderNodes(prev => [...prev, node]);
        setShowAddProvider(false);
      }} />}

      {/* Test Results Modal */}
      {testResults && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[6vh] sm:pt-[10vh]"
          onClick={() => setTestResults(null)}
        >
          <div className="absolute inset-0 bg-text-main/50" />
          <div
            className="relative bg-surface border border-border rounded-lg w-full max-w-[600px] max-h-[86vh] sm:max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3 border-b border-border bg-surface rounded-t-lg">
              <h3 className="font-semibold text-base">Test Results</h3>
              <button
                onClick={() => setTestResults(null)}
                className="p-1 rounded-md hover:bg-surface-2 text-text-muted hover:text-text-main transition-colors"
                aria-label="Close test results"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="p-5">
              <ProviderTestResultsView results={testResults} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProviderCard({ providerId, provider, href, stats, onToggle }) {
  const { connected, error, errorCode, errorTime, allDisabled, total, modelCount } = stats;
  const iconSrc = provider.type === "anthropic-compatible" ? "/providers/anthropic-m.png"
    : provider.type === "openai-compatible" ? (provider.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png")
    : getProviderIconSrc(providerId);
  return (
    <Link href={href} className="group block min-w-0">
      <div className={`min-w-0 px-4 py-3.5 transition-colors hover:bg-surface-2 ${allDisabled ? "opacity-55" : ""}`}>
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="size-8 shrink-0 flex items-center justify-center rounded-md">
              <ProviderIcon src={iconSrc} alt={provider.name} size={28} fallbackText={provider.textIcon || providerId.slice(0, 2).toUpperCase()} fallbackColor={provider.color} />
            </div>
            <div className="min-w-0 flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="truncate text-sm font-medium text-text-main">{provider.name || providerId}</h3>
              <div className="flex items-center gap-1.5 text-xs">
                {getStatusDisplay(connected, error, errorCode, allDisabled, provider.noAuth)}
                {errorTime && <span className="text-text-muted">{errorTime}</span>}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-4 sm:gap-6">
            <span className="text-xs text-text-muted tabular-nums text-right min-w-[68px]">
              {total} account{total === 1 ? "" : "s"}
            </span>
            <span className="hidden xs:inline-block sm:inline-block text-xs text-text-muted tabular-nums text-right min-w-[64px]">
              {modelCount === 0 ? "No models" : `${modelCount} model${modelCount === 1 ? "" : "s"}`}
            </span>
            {total > 0 ? (
              // Toggle lives inside the Link: stop the click from navigating.
              <div className="shrink-0 flex items-center" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle(allDisabled); }}>
                <Toggle size="sm" checked={!allDisabled} onChange={() => {}} title={allDisabled ? "Enable provider" : "Disable provider"} />
              </div>
            ) : (
              <div className="w-9 shrink-0" />
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

ProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.object.isRequired,
  href: PropTypes.string.isRequired,
  stats: PropTypes.object.isRequired,
  onToggle: PropTypes.func.isRequired,
};

function ProviderTestResultsView({ results }) {
  if (results.error && !results.results) {
    return (
      <div className="text-center py-6">
        <span className="material-symbols-outlined text-danger text-[18px] mb-2 block">
          error
        </span>
        <p className="text-sm text-danger">{results.error}</p>
      </div>
    );
  }

  const { summary, mode } = results;
  const items = results.results || [];
  const modeLabel =
    {
      oauth: "OAuth",
      free: "Free",
      apikey: "API Key",
      provider: "Provider",
      all: "All",
    }[mode] || mode;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-xs mb-1 sm:gap-3">
          <span className="text-text-muted">{modeLabel} Test</span>
          <Badge variant="success">
            {summary.passed} passed
          </Badge>
          {summary.failed > 0 && (
            <Badge variant="error">
              {summary.failed} failed
            </Badge>
          )}
          <span className="text-text-muted sm:ml-auto tabular-nums">
            {summary.total} tested
          </span>
        </div>
      )}
      {items.map((r, i) => (
        <div
          key={r.connectionId || i}
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs sm:flex-nowrap"
        >
          <span
            className={`material-symbols-outlined text-[16px] ${r.valid ? "text-success" : "text-danger"}`}
          >
            {r.valid ? "check_circle" : "error"}
          </span>
          <div className="min-w-0 flex-[1_1_160px]">
            <span className="block truncate font-medium sm:inline">
              {r.connectionName}
            </span>
            <span className="block truncate text-text-muted sm:ml-1.5 sm:inline">
              ({r.provider})
            </span>
          </div>
          {r.latencyMs !== undefined && (
            <span className="shrink-0 text-text-muted tabular-nums">
              {r.latencyMs}ms
            </span>
          )}
          <Badge variant={r.valid ? "success" : "error"}>
            {r.valid ? "OK" : r.diagnosis?.type || "ERROR"}
          </Badge>
        </div>
      ))}
      {items.length === 0 && (
        <div className="text-center py-4 text-text-muted text-sm">
          No active connections found for this group.
        </div>
      )}
    </div>
  );
}

ProviderTestResultsView.propTypes = {
  results: PropTypes.shape({
    mode: PropTypes.string,
    results: PropTypes.array,
    summary: PropTypes.shape({
      total: PropTypes.number,
      passed: PropTypes.number,
      failed: PropTypes.number,
    }),
    error: PropTypes.string,
  }).isRequired,
};
