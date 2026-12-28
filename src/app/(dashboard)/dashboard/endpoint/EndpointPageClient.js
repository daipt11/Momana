"use client";

import { useState, useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Badge, Card, Button, Input, Modal, CardSkeleton, Toggle, ConfirmModal, PageHeader } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import useSettingsStore from "@/store/settingsStore";
import EndpointRow from "./components/EndpointRow";
import SecurityWarning from "./components/SecurityWarning";
import KeyAccessControls from "./components/KeyAccessControls";
import QuickStartCard from "./components/QuickStartCard";
import { useNotificationStore } from "@/store/notificationStore";
export default function APIPageClient({ machineId }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [expandedKey, setExpandedKey] = useState(null);
  const [gatewayOnline, setGatewayOnline] = useState(null);

  const [requireApiKey, setRequireApiKey] = useState(false);

  // API key visibility toggle state
  const [visibleKeys, setVisibleKeys] = useState(new Set());

  // Client-side local/remote detection (UI hint only, not a security gate)
  const [isRemoteHost, setIsRemoteHost] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined")
      setIsRemoteHost(!["localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  }, []);

  const { copied, copy } = useCopyToClipboard();

  const announcedDefaultKey = useRef(false);

  useEffect(() => {
    fetchData();
    useSettingsStore.getState().fetchSettings({ force: true }).then((data) => {
      if (data) setRequireApiKey(data.requireApiKey || false);
    });
    fetch("/api/health", { cache: "no-store" })
      .then((res) => setGatewayOnline(res.ok))
      .catch(() => setGatewayOnline(false));
  }, []);

  const handleRequireApiKey = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ requireApiKey: value });
      if (updated) setRequireApiKey(value);
    } catch (error) {
      console.log("Error updating requireApiKey:", error);
    }
  };

  const fetchData = async () => {
    try {
      const fetchKeys = async () => {
        const res = await fetch("/api/keys");
        if (!res.ok) return [];
        const data = await res.json();
        return data.keys || [];
      };

      let existing = await fetchKeys();
      // Auto-provision a default key for first-time users so the endpoint works out of the box.
      if (existing.length === 0) {
        try {
          const createRes = await fetch("/api/keys", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Default Key" }),
          });
          if (createRes.ok) {
            if (!announcedDefaultKey.current) {
              announcedDefaultKey.current = true;
              useNotificationStore.getState().info('Created an API key named "Default Key"');
            }
            existing = await fetchKeys();
          }
        } catch { /* fall through to empty render */ }
      }
      setKeys(existing);
    } catch (error) {
      console.log("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateKey = async () => {
    if (!newKeyName.trim()) return;

    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newKeyName }),
      });
      const data = await res.json();

      if (res.ok) {
        setCreatedKey(data.key);
        await fetchData();
        setNewKeyName("");
        setShowAddModal(false);
      }
    } catch (error) {
      console.log("Error creating key:", error);
    }
  };

  const handleDeleteKey = async (id) => {
    setConfirmState({
      title: "Delete API Key",
      message: "Delete this API key?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
          if (res.ok) {
            setKeys(keys.filter((k) => k.id !== id));
            setVisibleKeys(prev => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }
        } catch (error) {
          console.log("Error deleting key:", error);
        }
      }
    });
  };

  const handleToggleKey = async (id, isActive) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, isActive } : k));
      }
    } catch (error) {
      console.log("Error toggling key:", error);
    }
  };

  // Save a key's access (restricted flag + allow list).
  const handleUpdateKeyAccess = async (id, access) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.key) {
        setKeys(prev => prev.map(k => k.id === id ? { ...k, access: data.key.access } : k));
      } else {
        console.log("Error updating key access:", data.error || res.status);
      }
    } catch (error) {
      console.log("Error updating key access:", error);
    }
  };

  const maskKey = (fullKey) => {
    if (!fullKey || fullKey.length <= 10) return fullKey || "";
    // Fixed-length mask so the row fits a phone width; the full key is still one click away (eye button).
    return fullKey.slice(0, 6) + "•".repeat(8) + fullKey.slice(-4);
  };

  const toggleKeyVisibility = (keyId) => {
    setVisibleKeys(prev => {
      const next = new Set(prev);
      if (next.has(keyId)) next.delete(keyId);
      else next.add(keyId);
      return next;
    });
  };

  const [baseUrl, setBaseUrl] = useState("/v1");

  // Hydration fix: Only access window on client side
  useEffect(() => {
    if (typeof window !== "undefined") {
      setBaseUrl(`${window.location.origin}/v1`);
    }
  }, []);

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="lg:col-span-2 [&>div]:mb-0">
        <PageHeader
          title="Endpoint & Key"
          subtitle="Manage your OpenAI-compatible /v1 gateway endpoint and API keys."
        />
      </div>
      <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:gap-6 sm:p-6 lg:col-start-1 lg:row-start-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-xl font-semibold text-text-main">API Endpoint</h2>
          <span role="status">
            <Badge variant={gatewayOnline ? "success" : gatewayOnline === null ? "neutral" : "warning"} dot size="lg">
              {gatewayOnline ? "Online" : gatewayOnline === null ? "Checking..." : "Unavailable"}
            </Badge>
          </span>
        </div>
        <div className="@container min-w-0 rounded-xl sm:bg-surface-2 sm:p-3">
          <EndpointRow label="API" url={baseUrl} copyId="local_url" copied={copied} onCopy={copy} />
        </div>

        {isRemoteHost && !requireApiKey && (
          <SecurityWarning message="Endpoint is exposed without an API key." />
        )}

        <SettingTile id="require-api-key" title="Require API key" description="Requests without a valid key will be rejected.">
          <Toggle label={<span className="sr-only">Require API key</span>} className="gap-0" checked={requireApiKey} onChange={() => handleRequireApiKey(!requireApiKey)} />
        </SettingTile>
      </Card>

      {/* API Keys */}
      <Card padding="none" className="min-w-0 p-4 sm:p-6 lg:col-span-2">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 id="api-keys-title" className="font-heading text-xl font-semibold text-text-main">API Keys</h2>
            <Badge size="lg">{keys.length} {keys.length === 1 ? "key" : "keys"}</Badge>
          </div>
          <Button icon="add" onClick={() => setShowAddModal(true)}>
            Create API Key
          </Button>
        </div>

        {keys.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-text-main">No API keys yet</p>
            <p className="mt-1 text-[13px] text-text-muted">Create your first API key to get started</p>
            <Button className="mt-4" variant="secondary" icon="add" onClick={() => setShowAddModal(true)}>
              Create Key
            </Button>
          </div>
        ) : (
          <div role="region" aria-labelledby="api-keys-title" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:shadow-focus">
            <table aria-labelledby="api-keys-title" className="w-full min-w-[36rem] text-left text-sm">
              <thead className="bg-bg text-xs uppercase tracking-wider text-text-muted">
                <tr>
                  <th scope="col" className="min-w-36 px-3 py-3 font-medium">Name</th>
                  <th scope="col" className="px-3 py-3 font-medium">Key</th>
                  <th scope="col" className="px-3 py-3 font-medium">Created</th>
                  <th scope="col" className="px-3 py-3 font-medium">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              {keys.map((key) => {
                const paused = key.isActive === false;
                const shown = visibleKeys.has(key.id);
                const isCopied = copied === key.id;
                const expanded = expandedKey === key.id;
                return <tbody key={key.id} className="border-t border-border even:bg-surface-2">
                  <tr>
                    <th scope="row" className="px-3 py-2 font-semibold">
                      <span className={`block [overflow-wrap:anywhere] ${paused ? "opacity-60" : ""}`}>{key.name}</span>
                      <Button
                        size="xs"
                        variant="ghost"
                        icon={expanded ? "expand_less" : "expand_more"}
                        aria-expanded={expanded}
                        aria-controls={`key-access-${key.id}`}
                        className="-ml-2 px-2"
                        onClick={() => setExpandedKey(expanded ? null : key.id)}
                      >
                        Access {key.access?.restricted ? "(restricted)" : ""}
                      </Button>
                    </th>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <code className={`max-w-40 overflow-x-auto whitespace-nowrap rounded-md bg-field px-2 py-1 font-mono text-[13px] text-text-main ${paused ? "opacity-60" : ""}`} tabIndex={shown ? 0 : undefined}>
                          {shown ? key.key : maskKey(key.key)}
                        </code>
                        <IconButton
                          icon={shown ? "visibility_off" : "visibility"}
                          label={shown ? "Hide key" : "Show key"}
                          onClick={() => toggleKeyVisibility(key.id)}
                        />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-text-muted tabular-nums">
                      {new Date(key.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-2"><Badge variant={paused ? "warning" : "success"} dot>{paused ? "Paused" : "Active"}</Badge></td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <IconButton
                          icon={isCopied ? "check" : "content_copy"}
                          label={isCopied ? "Copied" : "Copy API key"}
                          iconClassName={isCopied ? "text-success" : ""}
                          onClick={() => copy(key.key, key.id)}
                        />
                        <Toggle
                          size="sm"
                          className="gap-0"
                          label={<span className="sr-only">{`Enable API key ${key.name}`}</span>}
                          checked={key.isActive ?? true}
                          onChange={(checked) => {
                            if (key.isActive && !checked) {
                              setConfirmState({
                                title: "Pause API Key",
                                message: `Pause API key "${key.name}"?\n\nThis key will stop working immediately but can be resumed later.`,
                                onConfirm: async () => {
                                  setConfirmState(null);
                                  handleToggleKey(key.id, checked);
                                }
                              });
                            } else {
                              handleToggleKey(key.id, checked);
                            }
                          }}
                        />
                        <IconButton
                          icon="delete"
                          label={`Delete API key ${key.name}`}
                          tone="danger"
                          onClick={() => handleDeleteKey(key.id)}
                        />
                      </div>
                    </td>
                  </tr>
                  <tr id={`key-access-${key.id}`} hidden={!expanded}>
                    <td colSpan={5} className="border-t border-border px-3 py-2">
                      <KeyAccessControls
                        className="max-w-[17rem] sm:max-w-none"
                        apiKey={key}
                        onChange={(access) => handleUpdateKeyAccess(key.id, access)}
                        onRequestRestrict={() => setConfirmState({
                          title: "Restrict API Key",
                          message: `Restrict API key "${key.name}"?\n\nIt will only be able to call the combos and models you add. Until you add one, it can call nothing.`,
                          onConfirm: async () => {
                            setConfirmState(null);
                            handleUpdateKeyAccess(key.id, { restricted: true, allow: key.access?.allow || [] });
                          }
                        })}
                      />
                    </td>
                  </tr>
                </tbody>;
              })}
            </table>
          </div>
        )}
      </Card>

      <QuickStartCard url={baseUrl} keys={keys} maskKey={maskKey} copied={copied} onCopy={copy} />
      {/* Add Key Modal */}
      <Modal
        isOpen={showAddModal}
        title="Create API Key"
        onClose={() => {
          setShowAddModal(false);
          setNewKeyName("");
        }}
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Key Name"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Production Key"
          />
          <div className="flex gap-2">
            <Button onClick={handleCreateKey} fullWidth disabled={!newKeyName.trim()}>
              Create
            </Button>
            <Button
              onClick={() => {
                setShowAddModal(false);
                setNewKeyName("");
              }}
              variant="ghost"
              fullWidth
            >
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      {/* Created Key Modal */}
      <Modal
        isOpen={!!createdKey}
        title="API Key Created"
        onClose={() => setCreatedKey(null)}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-warning/50 bg-warning/10 p-4">
            <p className="text-sm text-warning mb-1 font-medium">
              Save this key now!
            </p>
            <p className="text-[13px] text-text-muted">
              Store this key securely. You can view or copy it later from the API Keys list.
            </p>
          </div>
          <div className="flex min-w-0 gap-2">
            <Input
              value={createdKey || ""}
              readOnly
              className="min-w-0 flex-1"
              inputClassName="font-mono text-sm"
            />
            <Button
              variant="secondary"
              icon={copied === "created_key" ? "check" : "content_copy"}
              onClick={() => copy(createdKey, "created_key")}
            >
              {copied === "created_key" ? "Copied!" : "Copy"}
            </Button>
          </div>
          <Button onClick={() => setCreatedKey(null)} fullWidth>
            Done
          </Button>
        </div>
      </Modal>

      {/* Confirm Modal */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}


APIPageClient.propTypes = {
  machineId: PropTypes.string.isRequired,
};

/** Quiet 32px icon-only button (copy, show, disable, delete). */
function IconButton({ icon, label, onClick, tone = "default", iconClassName = "" }) {
  const toneCls = tone === "danger"
    ? "hover:bg-danger/10 hover:text-danger"
    : "hover:bg-surface-2 hover:text-text-main";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-field text-text-muted transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)] ${toneCls}`}
    >
      <span aria-hidden="true" className={`material-symbols-outlined text-[16px] ${iconClassName}`}>{icon}</span>
    </button>
  );
}

IconButton.propTypes = {
  icon: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  onClick: PropTypes.func.isRequired,
  tone: PropTypes.oneOf(["default", "danger"]),
  iconClassName: PropTypes.string,
};

function SettingTile({ id, title, description, children }) {
  return (
    <div id={id} className="relative flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg bg-surface-2 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-text-main">{title}</p>
        {description && <p className="max-w-prose mt-0.5 text-[13px] text-text-muted">{description}</p>}
      </div>
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

SettingTile.propTypes = {
  id: PropTypes.string,
  title: PropTypes.string.isRequired,
  description: PropTypes.string,
  children: PropTypes.node,
};
