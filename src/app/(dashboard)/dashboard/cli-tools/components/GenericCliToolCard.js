"use client";

import { useState, useEffect } from "react";
import { Badge, Card, Button, ModelSelectModal, ManualConfigModal } from "@/shared/components";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { matchKnownEndpoint } from "./cliEndpointMatch";
import { getModelsByProviderId, PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";

const PI_CONTEXT_WINDOWS = [200000, 400000, 600000, 1000000];
const PI_MAX_TOKENS = [16000, 32000, 64000, 128000];
const PI_DEFAULT_CAPS = { contextWindow: 200000, maxTokens: 64000 };
const PI_CAP_LIMITS = { contextWindow: 2000000, maxTokens: 200000 };
const formatTokens = (n) =>
  n >= 1000000 ? `${+(n / 1000000).toFixed(2)}M` : `${Math.round(n / 1000)}k`;

const sanitizeCap = (v, fallback, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : fallback;
};

const capOptions = (values, current) =>
  values.includes(current) ? values : [...values, current].sort((a, b) => a - b);

const readPiModels = (cfg) => {
  const list = cfg?.providers?.["momana"]?.models;
  if (!Array.isArray(list) || list.length === 0) return null;
  const caps = {};
  const ids = list.map((m) => {
    const id = typeof m === "string" ? m : m.id;
    if (typeof m !== "string") {
      caps[id] = {
        contextWindow: sanitizeCap(m.contextWindow, PI_DEFAULT_CAPS.contextWindow, PI_CAP_LIMITS.contextWindow),
        maxTokens: sanitizeCap(m.maxTokens, PI_DEFAULT_CAPS.maxTokens, PI_CAP_LIMITS.maxTokens),
      };
    }
    return id;
  });
  return { ids, caps };
};

export default function GenericCliToolCard({
  tool,
  isExpanded,
  onToggle,
  baseUrl,
  apiKeys,
  activeProviders = [],
  cloudEnabled,
  initialStatus,
  tunnelEnabled,
  tunnelPublicUrl,
  tailscaleEnabled,
  tailscaleUrl,
}) {
  const [status, setStatus] = useState(() => initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [selectedApiKey, setSelectedApiKey] = useState(() => apiKeys?.[0]?.key || "");
  const [selectedModel, setSelectedModel] = useState(() => {
    const cfg = initialStatus?.config;
    return cfg?.model || cfg?.openai?.model || cfg?.providers?.["momana"]?.models?.[0]?.id || "";
  });
  const initialPi = readPiModels(initialStatus?.config);
  const [selectedModels, setSelectedModels] = useState(() => initialPi?.ids || []);
  const [modelCaps, setModelCaps] = useState(() => initialPi?.caps || {});
  const [modalOpen, setModalOpen] = useState(false);
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");

  const endpointUrl = `/api/cli-tools/${tool.id}-settings`;

  useEffect(() => {
    let active = true;
    if (isExpanded && !initialStatus) {
      fetch(endpointUrl)
        .then((res) => res.json())
        .then((data) => {
          if (active) {
            setStatus(data);
            const cfg = data?.config;
            if (tool.id === "pi") {
              const pi = readPiModels(cfg);
              if (pi) {
                setSelectedModels(pi.ids);
                setModelCaps(pi.caps);
              }
            } else {
              const mod = cfg?.model || cfg?.openai?.model || cfg?.providers?.["momana"]?.models?.[0]?.id;
              if (mod) setSelectedModel((prev) => prev || mod);
            }
          }
        })
        .catch((error) => {
          if (active) setStatus({ installed: false, error: error.message });
        });
    }
    return () => {
      active = false;
    };
  }, [isExpanded, initialStatus, endpointUrl, tool.id]);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch(endpointUrl);
      const data = await res.json();
      setStatus(data);
      const cfg = data?.config;
      if (tool.id === "pi") {
        const pi = readPiModels(cfg);
        if (pi) {
          setSelectedModels(pi.ids);
          setModelCaps(pi.caps);
        }
      } else {
        const mod = cfg?.model || cfg?.openai?.model || cfg?.providers?.["momana"]?.models?.[0]?.id;
        if (mod && !selectedModel) setSelectedModel(mod);
      }
    } catch (error) {
      setStatus({ installed: false, error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || `${baseUrl}/v1`;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getCurrentBaseUrl = () => {
    if (!status?.config) return "";
    const cfg = status.config;
    if (typeof cfg.baseUrl === "string") return cfg.baseUrl;
    if (typeof cfg.openai?.base_url === "string") return cfg.openai.base_url;
    if (typeof cfg.providers?.["momana"]?.base_url === "string") return cfg.providers["momana"].base_url;
    if (typeof cfg.providers?.["momana"]?.baseUrl === "string") return cfg.providers["momana"].baseUrl;
    return "";
  };

  const currentBaseUrl = getCurrentBaseUrl();

  const getConfigStatus = () => {
    if (!status?.installed) return null;
    if (!status.hasMomana) return "not_configured";
    if (currentBaseUrl && matchKnownEndpoint(currentBaseUrl, { tunnelPublicUrl, tailscaleUrl })) {
      return "configured";
    }
    return "configured";
  };

  const configStatus = getConfigStatus();

  const handleApply = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const keyToUse = (selectedApiKey && selectedApiKey.trim())
        ? selectedApiKey
        : (!cloudEnabled ? "sk_momana" : selectedApiKey);

      const payload = {
        baseUrl: getEffectiveBaseUrl(),
        apiKey: keyToUse,
      };

      if (tool.id === "pi") {
        payload.models = (selectedModels.length > 0 ? selectedModels : ["provider/model-id"]).map((id) => ({
          id,
          name: id,
          ...PI_DEFAULT_CAPS,
          ...modelCaps[id],
        }));
      } else {
        payload.model = selectedModel;
      }

      const res = await fetch(endpointUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        rememberEndpoint(getEffectiveBaseUrl());
        setMessage({ type: "success", text: data.message || "Settings applied successfully!" });
        await checkStatus();
      } else {
        setMessage({ type: "error", text: data.error?.message || "Failed to apply settings." });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setApplying(false);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    setMessage(null);
    try {
      const res = await fetch(endpointUrl, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: data.message || "Settings removed successfully." });
        await checkStatus();
      } else {
        setMessage({ type: "error", text: data.error?.message || "Failed to reset settings." });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setRestoring(false);
    }
  };

  const handleSelectModel = (model) => {
    if (tool.id === "pi") {
      if (!selectedModels.includes(model.value)) {
        setSelectedModels((prev) => [...prev, model.value]);
        setModelCaps((prev) => ({ ...prev, [model.value]: { ...PI_DEFAULT_CAPS, ...prev[model.value] } }));
      }
    } else {
      setSelectedModel(model.value);
    }
    setModalOpen(false);
  };

  const handleAddAllActiveModels = () => {
    const allModels = [];
    activeProviders.forEach((conn) => {
      const alias = PROVIDER_ID_TO_ALIAS[conn.provider] || conn.provider;
      const providerModels = getModelsByProviderId(conn.provider);
      providerModels.forEach((m) => {
        const val = `${alias}/${m.id}`;
        if (!allModels.includes(val)) allModels.push(val);
      });
    });
    if (allModels.length > 0) {
      setSelectedModels((prev) => Array.from(new Set([...prev, ...allModels])));
      setModelCaps((prev) => {
        const next = { ...prev };
        allModels.forEach((id) => { next[id] ||= { ...PI_DEFAULT_CAPS }; });
        return next;
      });
    }
  };

  const handleRemoveModel = (modelToRemove) => {
    setSelectedModels((prev) => prev.filter((m) => m !== modelToRemove));
    setModelCaps((prev) => {
      const next = { ...prev };
      delete next[modelToRemove];
      return next;
    });
  };

  const setModelCap = (modelId, key, value) => {
    setModelCaps((prev) => ({
      ...prev,
      [modelId]: {
        ...PI_DEFAULT_CAPS,
        ...prev[modelId],
        [key]: sanitizeCap(value, PI_DEFAULT_CAPS[key], PI_CAP_LIMITS[key]),
      },
    }));
  };

  const getInstallCommand = () => {
    switch (tool.id) {
      case "pi":
        return "curl -fsSL https://pi.dev/install.sh | sh  # or: npm install -g --ignore-scripts @earendil-works/pi-coding-agent";
      case "omp":
        return "npm install -g oh-my-pi";
      case "crush":
        return "brew install charmbracelet/tap/crush  # or go install github.com/charmbracelet/crush@latest";
      case "forge":
        return "cargo install forgecode";
      case "smelt":
        return "cargo install smelt";
      case "codewhale":
        return "cargo install codewhale";
      default:
        return `npm install -g ${tool.id}`;
    }
  };

  const getManualConfigContent = () => {
    const effectiveUrl = getEffectiveBaseUrl();
    const key = selectedApiKey || "sk_momana";
    const mod = selectedModel || "provider/model-id";

    switch (tool.id) {
      case "pi": {
        const modelsList = selectedModels.length > 0 ? selectedModels : [mod];
        return [
          {
            filename: "~/.pi/agent/models.json",
            content: JSON.stringify(
              {
                providers: {
                  "momana": {
                    baseUrl: effectiveUrl,
                    apiKey: key,
                    api: "openai-completions",
                    models: modelsList.map((id) => ({
                      id,
                      name: id,
                      ...PI_DEFAULT_CAPS,
                      ...modelCaps[id],
                    })),
                  },
                },
              },
              null,
              2
            ),
          },
        ];
      }
      case "omp":
        return [
          {
            filename: "~/.omp/agent/models.yml",
            content: `providers:\n  momana:\n    baseUrl: ${effectiveUrl}\n    apiKey: ${key}\n    api: openai-completions\n    authHeader: true\n    disableStrictTools: true\n    discovery:\n      type: proxy`,
          },
        ];
      case "crush":
        return [
          {
            filename: "~/.config/crush/crush.json",
            content: JSON.stringify(
              {
                providers: {
                  "momana": {
                    type: "openai-compat",
                    base_url: effectiveUrl,
                    api_key: key,
                    models: [{ id: mod, name: mod, context_window: 128000 }],
                  },
                },
              },
              null,
              2
            ),
          },
        ];
      case "forge":
        return [
          {
            filename: "~/.forge/config.toml",
            content: `# Forge config — managed by Momana\n\n[openai]\napi_key = "${key}"\nbase_url = "${effectiveUrl}"\nmodel = "${mod}"`,
          },
        ];
      case "smelt":
        return [
          {
            filename: "~/.smelt/config.json",
            content: JSON.stringify({ baseUrl: effectiveUrl, apiKey: key, model: mod, _managedBy: "momana" }, null, 2),
          },
        ];
      case "codewhale":
        return [
          {
            filename: "~/.codewhale/config.toml",
            content: `# CodeWhale config — managed by Momana\n\n[openai]\nbase_url = "${effectiveUrl}"\napi_key = "${key}"\nmodel = "${mod}"`,
          },
        ];
      default:
        return [];
    }
  };

  return (
    <Card padding="none" className="min-w-0 p-4 text-sm tabular-nums sm:p-6">
      {/* Header clickable */}
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-2">
            {tool.image ? (
              <Image
                src={tool.image}
                alt={tool.name}
                width={32}
                height={32}
                className="size-8 object-contain rounded-lg"
                sizes="32px"
                onError={(e) => { e.target.style.display = "none"; }}
                loading="lazy"
                decoding="async"
              />
            ) : tool.icon ? (
              <span className="material-symbols-outlined text-[18px] text-text-muted">
                {tool.icon}
              </span>
            ) : (
              <span className="material-symbols-outlined text-[18px] text-text-muted">terminal</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="break-words font-heading text-[28px] leading-tight font-bold sm:text-[32px]">{tool.name}</h1>
              {configStatus === "configured" && (
                <Badge variant="success">Connected</Badge>
              )}
              {configStatus === "not_configured" && (
                <Badge variant="warning">Not configured</Badge>
              )}
              {configStatus === "other" && (
                <Badge variant="neutral">Other</Badge>
              )}
            </div>
            <p className="mt-2 break-words text-sm text-text-muted">{tool.description}</p>
          </div>
        </div>
        <span className={`material-symbols-outlined text-text-muted text-[18px] transition-transform ${isExpanded ? "rotate-180" : ""}`}>
          expand_more
        </span>
      </div>

      {isExpanded && (
        <div className="mt-6 flex min-w-0 flex-col gap-4 border-t border-border pt-6">
          {checking && (
            <div className="flex items-center gap-2 text-text-muted">
              <span className="material-symbols-outlined animate-spin text-[16px] text-text-muted">progress_activity</span>
              <span>Checking {tool.name}...</span>
            </div>
          )}

          {!checking && status && !status.installed && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2 p-4">
                <div className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-warning text-[16px]">warning</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text-main">{tool.name} not detected locally</p>
                    <p className="text-sm text-text-muted">Manual configuration is still available if Momana is deployed on a remote server.</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:pl-9">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowManualConfigModal(true)}
                    className="text-text-main"
                  >
                    <span className="material-symbols-outlined text-[18px] mr-1 text-text-muted">content_copy</span>
                    Manual Config
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowInstallGuide(!showInstallGuide)}>
                    <span className="material-symbols-outlined text-[18px] mr-1 text-text-muted">{showInstallGuide ? "expand_less" : "help"}</span>
                    {showInstallGuide ? "Hide" : "How to Install"}
                  </Button>
                </div>
              </div>
              {showInstallGuide && (
                <div className="rounded-xl border border-border bg-surface-2 p-4">
                  <h4 className="mb-4 font-heading text-lg font-semibold">Installation Guide</h4>
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-text-muted mb-1">Install command:</p>
                      <code className="block max-w-full overflow-x-auto whitespace-nowrap rounded-lg border border-border bg-bg p-3 font-mono text-xs">{getInstallCommand()}</code>
                    </div>
                    {tool.docsUrl && (
                      <p className="text-xs text-text-muted">
                        Docs: <a href={tool.docsUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">{tool.docsUrl}</a>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {!checking && status?.installed && (
            <>
              <div className="flex flex-col gap-4">
                {/* Endpoint (selector) */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_auto_minmax(0,1fr)] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-text-muted sm:text-sm">Select Endpoint</span>
                  <span className="material-symbols-outlined hidden text-text-muted text-[16px] sm:inline">arrow_forward</span>
                  <BaseUrlSelect
                    value={customBaseUrl || getEffectiveBaseUrl()}
                    onChange={setCustomBaseUrl}
                    requiresExternalUrl={tool.requiresExternalUrl}
                    tunnelEnabled={tunnelEnabled}
                    tunnelPublicUrl={tunnelPublicUrl}
                    tailscaleEnabled={tailscaleEnabled}
                    tailscaleUrl={tailscaleUrl}
                    currentUrl={currentBaseUrl}
                  />
                </div>

                {/* Current configured */}
                {currentBaseUrl ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_auto_minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-text-muted sm:text-sm">Current</span>
                    <span className="material-symbols-outlined hidden text-text-muted text-[16px] sm:inline">arrow_forward</span>
                    <span className="min-w-0 truncate font-mono rounded-md bg-surface-2 px-2 py-2 text-xs text-text-muted sm:py-1.5">
                      {currentBaseUrl}
                    </span>
                  </div>
                ) : null}

                {/* API Key */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_auto_minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-text-muted sm:text-sm">API Key</span>
                  <span className="material-symbols-outlined hidden text-text-muted text-[16px] sm:inline">arrow_forward</span>
                  <ApiKeySelect value={selectedApiKey} onChange={setSelectedApiKey} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                {/* Models selector cho Pi (multi-models) */}
                {tool.id === "pi" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_auto_minmax(0,1fr)] sm:items-start sm:gap-2">
                    <span className="text-xs font-semibold text-text-muted sm:text-sm mt-1">Models</span>
                    <span className="material-symbols-outlined hidden text-text-muted text-[16px] sm:inline mt-1.5">arrow_forward</span>
                    <div className="flex-1 flex flex-col gap-2">
                      <div className="flex flex-wrap gap-1.5 min-h-[36px] p-2 bg-field rounded-md border border-border">
                        {selectedModels.length === 0 ? (
                          <span className="text-xs text-text-muted italic">No models selected. Add models to use in Pi.</span>
                        ) : (
                          selectedModels.map((modelId) => {
                            const caps = { ...PI_DEFAULT_CAPS, ...modelCaps[modelId] };
                            return (
                              <div
                                key={modelId}
                                className="flex w-full flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 py-1 text-xs text-text-main"
                              >
                                <span className="min-w-0 flex-1 basis-40 truncate font-mono">{modelId}</span>
                                <select
                                  value={caps.contextWindow}
                                  onChange={(e) => setModelCap(modelId, "contextWindow", e.target.value)}
                                  title="Context window"
                                  className="shrink-0 rounded-md border border-border bg-surface px-1 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/50 tabular-nums"
                                >
                                  {capOptions(PI_CONTEXT_WINDOWS, caps.contextWindow).map((n) => (
                                    <option key={n} value={n}>{formatTokens(n)} ctx</option>
                                  ))}
                                </select>
                                <select
                                  value={caps.maxTokens}
                                  onChange={(e) => setModelCap(modelId, "maxTokens", e.target.value)}
                                  title="Max output tokens"
                                  className="rounded-md border border-border bg-surface px-1 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/50 tabular-nums"
                                >
                                  {capOptions(PI_MAX_TOKENS, caps.maxTokens).map((n) => (
                                    <option key={n} value={n}>{formatTokens(n)} out</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveModel(modelId)}
                                  className="text-text-muted hover:text-danger rounded-md p-0.5"
                                >
                                  <span className="material-symbols-outlined text-[16px] text-text-muted">close</span>
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setModalOpen(true)}
                          disabled={!activeProviders?.length}
                        >
                          <span className="material-symbols-outlined text-[16px] mr-1 text-text-muted">add</span>
                          Add Model
                        </Button>
                        {activeProviders?.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={handleAddAllActiveModels}
                            className="text-xs text-primary hover:text-primary-hover"
                          >
                            + Add All Active Models
                          </Button>
                        )}
                        {selectedModels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedModels([])}
                            className="text-xs text-text-muted hover:text-danger ml-auto"
                          >
                            Clear all
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Model (1 model cho các tool khác, trừ omp) */}
                {tool.id !== "omp" && tool.id !== "pi" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_auto_minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-text-muted sm:text-sm">Model</span>
                    <span className="material-symbols-outlined hidden text-text-muted text-[16px] sm:inline">arrow_forward</span>
                    <div className="relative w-full min-w-0">
                      <input
                        type="text"
                        value={selectedModel}
                        onChange={(e) => setSelectedModel(e.target.value)}
                        placeholder="provider/model-id"
                        className="w-full min-w-0 pl-2 pr-7 py-2 bg-field rounded-md border border-border text-xs focus:outline-none focus:ring-1 focus:ring-primary/50 sm:py-1.5 font-mono"
                      />
                      {selectedModel && (
                        <button
                          onClick={() => setSelectedModel("")}
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-danger rounded-md transition-colors"
                          title="Clear"
                        >
                          <span className="material-symbols-outlined text-[16px] text-text-muted">close</span>
                        </button>
                      )}
                    </div>
                    <button
                      onClick={() => setModalOpen(true)}
                      disabled={!activeProviders?.length}
                      className={`w-full sm:w-auto rounded-md border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${
                        activeProviders?.length
                          ? "bg-surface border-border text-text-main hover:border-primary cursor-pointer"
                          : "opacity-50 cursor-not-allowed border-border"
                      }`}
                    >
                      Select Model
                    </button>
                  </div>
                )}
              </div>

              {/* Messages */}
              {message && (
                <div
                  className={`p-3 rounded-lg text-sm ${
                    message.type === "success"
                      ? "bg-surface-2 text-success  border border-border"
                      : "bg-surface-2 text-danger  border border-border"
                  }`}
                >
                  {message.text}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleApply}
                    disabled={applying || checking}
                  >
                    {applying ? "Applying..." : "Apply Settings"}
                  </Button>
                  {status?.hasMomana && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleRestore}
                      disabled={restoring || checking}
                      className="text-text-main hover:text-danger hover:border-border"
                    >
                      {restoring ? "Removing..." : "Remove from Tool"}
                    </Button>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowManualConfigModal(true)}
                >
                  <span className="material-symbols-outlined text-[18px] mr-1 text-text-muted">code</span>
                  Manual Config
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <ModelSelectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSelect={handleSelectModel}
        activeProviders={activeProviders}
      />

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title={`${tool.name} Configuration`}
        configs={getManualConfigContent()}
      />
    </Card>
  );
}
