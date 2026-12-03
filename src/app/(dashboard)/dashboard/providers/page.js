"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import {
  Card,
  CardSkeleton,
  Input,
  PageHeader,
  Badge,
  Button,
  Toggle,
} from "@/shared/components";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { AI_PROVIDERS, FREE_PROVIDERS, MEDIA_PROVIDER_KINDS, isCustomEmbeddingProvider } from "@/shared/constants/providers";
import { getAddedModelIds } from "./addedModelCount";
import { getAddedProviders, getMediaHref, getServiceKinds } from "./addedProviders";
import { getErrorCode, getRelativeTime } from "@/shared/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import AddProviderModal from "./components/AddProviderModal";
import ProviderSummaryCard, { getProviderAuthModes, PROVIDER_AUTH_LABELS } from "./components/ProviderSummaryCard";

const SERVICE_KINDS = [{ id: "llm", label: "Chat" }, ...MEDIA_PROVIDER_KINDS];
const FILTERS = [
  ["all", "All"],
  ["oauth", PROVIDER_AUTH_LABELS.oauth],
  ["apikey", PROVIDER_AUTH_LABELS.apikey],
  ["free", "Free"],
  ["errors", "Errors"],
];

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
  const [filter, setFilter] = useState("all");
  const notify = useNotificationStore();
  const searchQuery = useHeaderSearchStore((s) => s.query);
  const setSearchQuery = useHeaderSearchStore((s) => s.setQuery);
  const registerSearch = useHeaderSearchStore((s) => s.register);
  const unregisterSearch = useHeaderSearchStore((s) => s.unregister);

  useEffect(() => {
    registerSearch("Search providers...");
    return () => unregisterSearch();
  }, [registerSearch, unregisterSearch]);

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

  const getProviderStats = (providerId, services) => {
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

    const providerNode = providerNodes.find((node) => node.id === providerId);
    const modelCount = new Set(services.flatMap(({ id: kind }) => getAddedModelIds({
      ...modelData, providerId, kind,
      providerNode,
    }))).size;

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
  const query = searchQuery.trim().toLowerCase();
  const providerEntries = addedProviders.map((provider) => {
    const kinds = provider.type === "custom-embedding" || isCustomEmbeddingProvider(provider.id)
      ? ["embedding"]
      : getServiceKinds(provider);
    const services = SERVICE_KINDS.filter(({ id }) => kinds.includes(id)).map(({ id, label }) => ({
      id,
      label,
      href: id === "llm" ? `/dashboard/providers/${provider.id}` : getMediaHref(id, provider.id),
    }));
    return { provider, services, stats: getProviderStats(provider.id, services) };
  });
  const visibleProviders = providerEntries.filter(({ provider, stats }) => {
    if (query && ![provider.name, provider.id, provider.alias, provider.prefix]
      .some((value) => value?.toLowerCase().includes(query))) return false;
    if (filter === "all") return true;
    if (filter === "errors") return stats.error > 0 && !stats.allDisabled;
    if (filter === "free") return !!(FREE_PROVIDERS[provider.id] || provider.hasFree);
    return getProviderAuthModes(provider).includes(filter);
  });

  const allStats = visibleProviders.map(({ stats }) => stats);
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
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <span className="font-medium uppercase tracking-wider text-primary-ink">Upstream gateway</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono">{addedProviders.length} configured</span>
      </div>
      <PageHeader
        title="Providers"
        subtitle="Connect upstream accounts via OAuth or API key"
        actions={
          <>
            <Button variant="secondary" icon="speed" disabled={!!testingMode || connections.length === 0} onClick={() => handleBatchTest("all")}>
              {testingMode ? "Testing..." : "Test all"}
            </Button>
            <Button icon="add" onClick={() => setShowAddProvider(true)}>Add provider</Button>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <Input
            type="search"
            icon="search"
            aria-label="Search providers"
            placeholder="Search providers"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-full sm:w-72"
            inputClassName="h-9 rounded-lg"
          />
          <div role="group" aria-label="Filter providers" className="flex flex-wrap items-center gap-2">
            {FILTERS.map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={filter === value ? "primary" : "secondary"}
                className="rounded-full"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value === "errors" && <span aria-hidden="true" className="size-1.5 rounded-full bg-danger" />}
                {label}
              </Button>
            ))}
          </div>
        </div>
        <div role="status" className="-mt-3 flex flex-wrap items-center gap-2 font-mono text-xs text-text-muted">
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
              <span className="text-success-ink tabular-nums">
                {connectedProviders} connected
              </span>
            </>
          )}
          {providersWithError > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-danger-ink font-medium tabular-nums">
                {providersWithError} with error{providersWithError === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
        {addedProviders.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <p className="mb-4 text-sm text-text-muted">No providers added yet.</p>
            <Button variant="secondary" onClick={() => setShowAddProvider(true)}>Add provider</Button>
          </div>
        ) : visibleProviders.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <p className="text-sm text-text-muted">No providers match your search and filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleProviders.map(({ provider, services, stats }) => (
              <ProviderCard
                key={provider.id}
                providerId={provider.id}
                provider={provider}
                services={services}
                stats={stats}
                onToggle={active => handleToggleProvider(provider.id, active)}
              />
            ))}
          </div>
        )}
        {testResults && (
          <Card padding="none" className="min-w-0">
            <details open className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-xl p-4 focus-visible:outline-none focus-visible:shadow-focus sm:p-6 [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="material-symbols-outlined text-xl text-primary-ink">fact_check</span>
                <span className="font-heading text-xl font-semibold">Test Results</span>
                {testResults.summary && <Badge>{testResults.summary.total} tested</Badge>}
                <span aria-hidden="true" className="material-symbols-outlined ml-auto text-text-muted group-open:rotate-180">expand_more</span>
              </summary>
              <div className="px-4 pb-4 sm:px-6 sm:pb-6">
                <ProviderTestResultsView results={testResults} providers={addedProviders} />
              </div>
            </details>
          </Card>
        )}
      </div>
      {showAddProvider && <AddProviderModal connections={connections} onClose={() => setShowAddProvider(false)} onCreated={node => {
        setProviderNodes(prev => [...prev, node]);
        setShowAddProvider(false);
      }} />}
    </div>
  );
}

function ProviderCard({ providerId, provider, services, stats, onToggle }) {
  const { connected, error, errorCode, errorTime, allDisabled, total, modelCount } = stats;
  const iconSrc = provider.type === "anthropic-compatible" ? "/providers/anthropic-m.png"
    : provider.type === "openai-compatible" ? (provider.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png")
    : getProviderIconSrc(providerId);
  return (
    <ProviderSummaryCard
      provider={provider}
      href={services[0]?.href || `/dashboard/providers/${providerId}`}
      services={services}
      iconSrc={iconSrc}
      total={total}
      modelCount={modelCount}
      hasError={error > 0 && !allDisabled}
      statusTone={!allDisabled && (connected > 0 || provider.noAuth) ? "success" : "neutral"}
      status={
        <>
          {getStatusDisplay(connected, error, errorCode, allDisabled, provider.noAuth)}
          {errorTime && <span className="text-text-muted">{errorTime}</span>}
        </>
      }
      toggle={total > 0 && (
        <Toggle
          size="sm"
          className="gap-0"
          checked={!allDisabled}
          onChange={onToggle}
          label={<span className="sr-only">{allDisabled ? "Enable" : "Disable"} {provider.name || providerId}</span>}
        />
      )}
    />
  );
}

ProviderCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.object.isRequired,
  services: PropTypes.array.isRequired,
  stats: PropTypes.object.isRequired,
  onToggle: PropTypes.func.isRequired,
};

function ProviderTestResultsView({ results, providers }) {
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
        </div>
      )}
      {items.length > 0 && (
        <div role="region" aria-label="Provider test results" tabIndex={0} className="overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:shadow-focus">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="bg-bg text-xs font-medium uppercase tracking-wider text-text-muted">
              <tr>
                <th scope="col" className="px-4 py-2">Provider</th>
                <th scope="col" className="px-4 py-2">Auth</th>
                <th scope="col" className="px-4 py-2">Status</th>
                <th scope="col" className="px-4 py-2 text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((r, i) => {
                const rateLimited = !r.valid && r.diagnosis?.type === "upstream_rate_limited";
                const status = r.valid ? "Healthy" : rateLimited ? "Rate limited" : r.diagnosis?.type?.replaceAll("_", " ") || "Error";
                return <tr key={r.connectionId || i} className={r.valid ? undefined : rateLimited ? "bg-warning/5" : "bg-danger/5"}>
                  <td className="px-4 py-2">
                    <span className="block font-medium [overflow-wrap:anywhere]">
                      {providers.find(({ id }) => id === r.provider)?.name || r.provider}
                    </span>
                    <span className="block font-mono text-xs text-text-muted [overflow-wrap:anywhere]">{r.connectionName}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2">{PROVIDER_AUTH_LABELS[r.authType] || r.authType || "Not reported"}</td>
                  <td className="px-4 py-2">
                    <Badge variant={r.valid ? "success" : rateLimited ? "warning" : "error"} dot>
                      {status}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs text-text-muted">
                    {r.latencyMs > 0 ? `${r.latencyMs}ms` : "Not reported"}
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
      {items.length === 0 && (
        <div className="text-center py-4 text-text-muted text-sm">
          No active connections found for this group.
        </div>
      )}
    </div>
  );
}

ProviderTestResultsView.propTypes = {
  providers: PropTypes.array.isRequired,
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
