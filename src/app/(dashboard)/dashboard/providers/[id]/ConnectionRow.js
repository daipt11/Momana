"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import PropTypes from "prop-types";
import { Badge, Toggle, Tooltip } from "@/shared/components";
import CooldownTimer from "./CooldownTimer";

export default function ConnectionRow({ connection, proxyPools, isOAuth, isFirst, isLast, onMoveUp, onMoveDown, onToggleActive, onUpdateProxy, onEdit, onDelete, onTopup, oneByOneStatus = null, autoPing = null }) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const copyKeyTimeoutRef = useRef(null);
  const proxyDropdownRef = useRef(null);
  const proxyBtnRef = useRef(null);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);

  useEffect(() => {
    return () => {
      if (copyKeyTimeoutRef.current) {
        clearTimeout(copyKeyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyApiKey = async () => {
    try {
      const res = await fetch(`/api/provider-keys/${connection.id}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        console.log("Failed to fetch API key");
        return;
      }
      const data = await res.json();
      if (!data?.apiKey) {
        console.log("No API key returned");
        return;
      }
      await navigator.clipboard.writeText(data.apiKey);
      setCopiedKey(true);
      if (copyKeyTimeoutRef.current) {
        clearTimeout(copyKeyTimeoutRef.current);
      }
      copyKeyTimeoutRef.current = setTimeout(() => {
        setCopiedKey(false);
      }, 1500);
    } catch (err) {
      console.log("Error copying API key:", err?.message || "Unknown error");
    }
  };

  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy = connection.providerSpecificData?.connectionProxyEnabled === true && !!connection.providerSpecificData?.connectionProxyUrl;
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId
      ? `Pool: ${boundProxyPoolId} (inactive/missing)`
      : hasLegacyProxy
        ? `Legacy: ${connection.providerSpecificData?.connectionProxyUrl}`
        : "";
  const autoPingTooltip = (() => {
    if (!autoPing) return "";
    const activeModes = [];
    if (autoPing.reactiveOn) activeModes.push("On reset");
    if (autoPing.scheduleOn) activeModes.push(`Scheduled (${autoPing.scheduleSummary || "active"})`);
    if (activeModes.length > 0) {
      return `Auto-ping active: ${activeModes.join(" + ")}. Click to configure.`;
    }
    return "Auto-starts a new window on quota reset or fixed schedule. Click to configure.";
  })();

  let maskedProxyUrl = "";
  if (boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl) {
    const rawProxyUrl = boundProxyPool?.proxyUrl || connection.providerSpecificData?.connectionProxyUrl;
    try {
      const parsed = new URL(rawProxyUrl);
      maskedProxyUrl = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
    } catch {
      maskedProxyUrl = rawProxyUrl;
    }
  }

  const noProxyText = boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";

  let proxyBadgeVariant = "default";
  if (boundProxyPool?.isActive === true) {
    proxyBadgeVariant = "success";
  } else if (boundProxyPoolId || hasLegacyProxy) {
    proxyBadgeVariant = "error";
  }

  // Render via portal + fixed positioning so ancestor overflow (scrollable
  // connections list) can't clip the dropdown
  const toggleProxyDropdown = () => {
    if (showProxyDropdown) {
      setShowProxyDropdown(false);
      return;
    }
    const rect = proxyBtnRef.current?.getBoundingClientRect();
    if (!rect) {
      setShowProxyDropdown(true);
      return;
    }
    const estimatedHeight = ((proxyPools?.length || 0) + 1) * 34 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setProxyDropdownStyle({
      position: "fixed",
      right: window.innerWidth - rect.right,
      ...(flipUp
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 4, maxHeight: Math.max(spaceBelow - 8, 120) }),
    });
    setShowProxyDropdown(true);
  };

  // Close dropdown when clicking outside, scrolling, or resizing
  useEffect(() => {
    if (!showProxyDropdown) return;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      ) return;
      setShowProxyDropdown(false);
    };
    const close = () => setShowProxyDropdown(false);
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [showProxyDropdown]);

  const handleSelectProxy = async (poolId) => {
    setUpdatingProxy(true);
    try {
      await onUpdateProxy(poolId === "__none__" ? null : poolId);
    } finally {
      setUpdatingProxy(false);
      setShowProxyDropdown(false);
    }
  };

  const rowAuthType = connection.authType || (isOAuth ? "oauth" : "apikey");
  const isOAuthConnection = rowAuthType === "oauth";
  const isCookieConnection = rowAuthType === "cookie";
  const isLeaseConnection = rowAuthType === "mcode-lease";
  const showApiKeyPreview = (connection.authType === "apikey" || (!connection.authType && !isOAuth)) && !!connection.apiKeyPreview;
  const authIcon = isLeaseConnection ? "desktop_windows" : isCookieConnection ? "cookie" : isOAuthConnection ? "lock" : "key";
  const authLabel = isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth" : isCookieConnection ? "Cookie" : "API Key";
  const displayName = connection.name?.trim()
    || connection.email?.trim()
    || connection.displayName?.trim()
    || (isLeaseConnection ? "Desktop Lease" : isOAuthConnection ? "OAuth Account" : isCookieConnection ? "Cookie Account" : "API Key");
  const secondaryDisplayName = connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()
    ? connection.email.trim()
    : connection.name?.trim() && connection.displayName?.trim() && connection.name.trim() !== connection.displayName.trim()
      ? connection.displayName.trim()
      : null;

  // Use useState + useEffect for impure Date.now() to avoid calling during render
  const [isCooldown, setIsCooldown] = useState(false);

  // Get earliest model lock timestamp (useEffect handles the Date.now() comparison)
  const modelLockUntil = Object.entries(connection)
    .filter(([k]) => k.startsWith("modelLock_"))
    .map(([, v]) => v)
    .filter(v => !!v)
    .sort()[0] || null;

  useEffect(() => {
    const checkCooldown = () => {
      const until = Object.entries(connection)
        .filter(([k]) => k.startsWith("modelLock_"))
        .map(([, v]) => v)
        .filter(v => v && new Date(v).getTime() > Date.now())
        .sort()[0] || null;
      setIsCooldown(!!until);
    };

    checkCooldown();
    const interval = modelLockUntil ? setInterval(checkCooldown, 1000) : null;
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [modelLockUntil]);

  // Determine effective status (override unavailable if cooldown expired)
  const effectiveStatus = (connection.testStatus === "unavailable" && !isCooldown)
    ? "active"  // Cooldown expired -> treat as active
    : connection.testStatus;

  const getStatusVariant = () => getConnectionStatusVariant(connection.isActive, effectiveStatus);

  const getStatusLabel = () => {
    if (connection.isActive === false) return "Disabled";
    if (isCooldown) return "Cooldown";
    if (effectiveStatus === "active" || effectiveStatus === "success") return "Connected";
    if (effectiveStatus === "error" || effectiveStatus === "expired" || effectiveStatus === "unavailable") return "Error";
    return "Not tested";
  };

  const getOneByOneVariant = () => {
    if (!oneByOneStatus) return "default";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return "error";
    if (oneByOneStatus.state === "testing") return "primary";
    return "default";
  };

  const getOneByOneLabel = () => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") return "Queued";
    if (oneByOneStatus.state === "testing") return "Testing...";
    if (oneByOneStatus.state === "success") return "Passed";
    if (oneByOneStatus.state === "failed") return oneByOneStatus.error ? `Failed: ${oneByOneStatus.error}` : "Failed";
    return null;
  };

  const latencyValue = oneByOneStatus?.latencyMs ?? connection.latencyMs ?? connection.lastLatencyMs;

  return (
    <div className={`group flex min-w-0 flex-col gap-3 px-3 py-3 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between ${connection.isActive === false ? "opacity-60" : ""}`}>
      <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
        {/* Priority arrows */}
        <div className="flex shrink-0 flex-col">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={isFirst}
            aria-label="Move priority up"
            className={`p-0.5 rounded-md transition-colors ${isFirst ? "text-text-muted/30 cursor-not-allowed" : "hover:bg-surface-3 text-text-muted hover:text-text-main"}`}
          >
            <span className="material-symbols-outlined text-[16px]">keyboard_arrow_up</span>
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={isLast}
            aria-label="Move priority down"
            className={`p-0.5 rounded-md transition-colors ${isLast ? "text-text-muted/30 cursor-not-allowed" : "hover:bg-surface-3 text-text-muted hover:text-text-main"}`}
          >
            <span className="material-symbols-outlined text-[16px]">keyboard_arrow_down</span>
          </button>
        </div>
        <span className="material-symbols-outlined shrink-0 text-[18px] text-text-muted">
          {authIcon}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex min-w-0 max-w-full items-center gap-1.5">
              <span className="shrink-0 font-mono text-xs text-text-muted tabular-nums">#{connection.priority}</span>
              <p className="min-w-0 truncate text-sm font-medium text-text-main">{displayName}</p>
            </div>
            <Badge className="text-xs" variant={getStatusVariant()} size="md" dot>
              {getStatusLabel()}
            </Badge>
            <Badge className="text-xs" variant="default" size="md">
              {authLabel}
            </Badge>
            {showApiKeyPreview && (
              <span className="inline-flex items-center gap-1.5">
                <span className="font-mono text-xs text-text-muted">
                  {connection.apiKeyPreview}
                </span>
                <button
                  type="button"
                  onClick={handleCopyApiKey}
                  aria-label="Copy API key"
                  title={copiedKey ? "Copied" : "Copy API key"}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] text-text-muted hover:text-text-main hover:bg-surface-3 transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {copiedKey ? "check" : "content_copy"}
                  </span>
                </button>
              </span>
            )}
            {getOneByOneLabel() && (
              <Badge className="text-xs" variant={getOneByOneVariant()} size="md">
                {getOneByOneLabel()}
              </Badge>
            )}
            {latencyValue !== undefined && latencyValue !== null && (
              <span className="font-mono text-xs text-text-muted tabular-nums">
                {latencyValue}ms
              </span>
            )}
          </div>
          {secondaryDisplayName && (
            <p className="text-xs text-text-muted truncate mt-0.5">{secondaryDisplayName}</p>
          )}
          {(hasAnyProxy || (isCooldown && connection.isActive !== false) || (connection.lastError && connection.isActive !== false) || !!connection.globalPriority) && (
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
              {hasAnyProxy && (
                <Badge className="text-xs" variant={proxyBadgeVariant} size="md">
                  Proxy
                </Badge>
              )}
              {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
              {connection.lastError && connection.isActive !== false && (
                <span className="max-w-full truncate text-xs text-danger-ink sm:max-w-[360px]" title={connection.lastError}>
                  {connection.lastError}
                </span>
              )}
              {connection.globalPriority && (
                <span className="font-mono text-xs text-text-muted tabular-nums">Auto: {connection.globalPriority}</span>
              )}
            </div>
          )}
          {hasAnyProxy && (
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <span className="max-w-full truncate text-xs text-text-muted sm:max-w-[420px]" title={proxyDisplayText}>
                {proxyDisplayText}
              </span>
              {maskedProxyUrl && (
                <code className="max-w-full truncate rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-text-muted sm:max-w-[260px]">
                  {maskedProxyUrl}
                </code>
              )}
              {noProxyText && (
                <span className="max-w-full truncate text-xs text-text-muted sm:max-w-[320px]" title={noProxyText}>
                  no_proxy: {noProxyText}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
        <div className="flex flex-wrap items-center gap-1">
          {/* Proxy button with inline dropdown */}
          {(proxyPools || []).length > 0 && (
            <div>
              <button
                type="button"
                ref={proxyBtnRef}
                onClick={toggleProxyDropdown}
                aria-label="Configure proxy"
                title="Proxy"
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs transition-colors hover:bg-surface-3 ${hasAnyProxy ? "text-primary-ink font-medium" : "text-text-muted hover:text-text-main"}`}
                disabled={updatingProxy}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {updatingProxy ? "progress_activity" : "lan"}
                </span>
                <span>Proxy</span>
              </button>
              {showProxyDropdown && createPortal(
                <div
                  ref={proxyDropdownRef}
                  style={proxyDropdownStyle}
                  className="z-50 max-w-[78vw] min-w-[160px] overflow-y-auto rounded-lg border border-border bg-surface py-1"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectProxy("__none__")}
                    className={`w-full text-left px-3 py-1.5 text-sm hover:bg-surface-2 ${!boundProxyPoolId ? "text-primary-ink font-medium" : "text-text-main"}`}
                  >
                    None
                  </button>
                  {(proxyPools || []).map((pool) => (
                    <button
                      type="button"
                      key={pool.id}
                      onClick={() => handleSelectProxy(pool.id)}
                      className={`w-full text-left px-3 py-1.5 text-sm hover:bg-surface-2 ${boundProxyPoolId === pool.id ? "text-primary-ink font-medium" : "text-text-main"}`}
                    >
                      {pool.name}
                    </button>
                  ))}
                </div>,
                document.body
              )}
            </div>
          )}
          {autoPing && (
            <Tooltip text={autoPingTooltip}>
              <button
                type="button"
                onClick={autoPing.onConfigure}
                aria-label="Configure auto-ping"
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs transition-colors hover:bg-surface-3 ${autoPing.isActive ? "text-primary-ink font-medium" : "text-text-muted hover:text-text-main"}`}
              >
                <span className="material-symbols-outlined text-[16px]">bolt</span>
                <span>Auto-ping</span>
              </button>
            </Tooltip>
          )}
          {onTopup && (
            <button
              type="button"
              onClick={onTopup}
              aria-label={`Top up ${displayName}`}
              title="Top up quota"
              className="inline-flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[16px]">add_card</span>
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${displayName}`}
            title="Edit connection"
            className="inline-flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main"
          >
            <span className="material-symbols-outlined text-[16px]">edit</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${displayName}`}
            title="Delete connection"
            className="inline-flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-danger"
          >
            <span className="material-symbols-outlined text-[16px]">delete</span>
          </button>
        </div>
        <Toggle
          size="sm"
          checked={connection.isActive ?? true}
          onChange={onToggleActive}
          title={(connection.isActive ?? true) ? "Disable connection" : "Enable connection"}
        />
      </div>
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
    authType: PropTypes.string,
    apiKeyPreview: PropTypes.string,
  }).isRequired,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    proxyUrl: PropTypes.string,
    noProxy: PropTypes.string,
    isActive: PropTypes.bool,
  })),
  isOAuth: PropTypes.bool.isRequired,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onTopup: PropTypes.func,
  oneByOneStatus: PropTypes.shape({
    state: PropTypes.string,
    error: PropTypes.string,
  }),
  autoPing: PropTypes.shape({
    isActive: PropTypes.bool,
    provider: PropTypes.string,
    reactiveOn: PropTypes.bool,
    scheduleOn: PropTypes.bool,
    scheduleSummary: PropTypes.string,
    onConfigure: PropTypes.func,
  }),
};
