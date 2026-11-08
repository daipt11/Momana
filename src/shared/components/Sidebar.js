"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import useSettingsStore from "@/store/settingsStore";
import Button from "./Button";
import { ConfirmModal } from "./Modal";

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "api" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  // { href: "/dashboard/basic-chat", label: "Basic Chat", icon: "chat" }, // Hidden
  { href: "/dashboard/combos", label: "Combo", icon: "layers" },
  { href: "/dashboard/usage", label: "Usage", icon: "bar_chart" },
  { href: "/dashboard/cli-tools", label: "CLI Tools", icon: "terminal" },
];

const debugItems = [
  { href: "/dashboard/console-log", label: "Console Log", icon: "terminal" },
  { href: "/dashboard/translator", label: "Translator", icon: "translate" },
];

const systemItems = [
  { href: "/dashboard/proxy-pools", label: "Proxy Pools", icon: "lan" },
];

export default function Sidebar({ onClose }) {
  const pathname = usePathname();
  const [isDisconnected, setIsDisconnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [shutdownCountdown, setShutdownCountdown] = useState(0);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const { copied, copy } = useCopyToClipboard(2000);

  const INSTALL_CMD = UPDATER_CONFIG.installCmdLatest;

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  // Lazy check for new npm version in background after initial render
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then(res => res.json())
        .then(data => { if (data.hasUpdate) setUpdateInfo(data); })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  // Open manual update panel (no countdown yet — user must click Copy to trigger shutdown)
  const handleUpdate = () => {
    setShowUpdateModal(false);
    setIsUpdating(true);
  };

  // Triggered by Copy button inside ManualUpdatePanel: copy + countdown + shutdown
  const handleCopyAndShutdown = async () => {
    try { await navigator.clipboard.writeText(INSTALL_CMD); } catch { /* clipboard blocked */ }
    copy(INSTALL_CMD);
    let remaining = UPDATER_CONFIG.shutdownCountdownSec;
    setShutdownCountdown(remaining);
    const timer = setInterval(() => {
      remaining -= 1;
      setShutdownCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        fetch("/api/version/shutdown", { method: "POST" }).catch(() => {});
        setIsDisconnected(true);
      }
    }, 1000);
  };

  const handleCancelUpdate = () => {
    setIsUpdating(false);
    setShutdownCountdown(0);
  };

  // Note: legacy updater poll removed. New flow: copy install cmd + shutdown server,
  // user runs the command manually in another terminal.


  return (
    <>
      <aside className="dashboard-sidebar flex h-full min-h-0 shrink-0 flex-col bg-sidebar text-text-main">
        {/* Product mark and name */}
        <div className="shrink-0">
          <Link href="/dashboard" aria-label={APP_CONFIG.name} title={APP_CONFIG.name} onClick={onClose} className="sidebar-brand flex h-12 items-center gap-2 px-5 rounded-brand focus-visible:outline-none focus-visible:shadow-focus">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <path d="m7.5 12 3 3 6-6" />
            </svg>
            <span className="sidebar-label text-sm font-semibold text-text-main">{APP_CONFIG.name}</span>
            <span className="sidebar-label ml-auto text-xs text-text-muted tabular-nums">v{APP_CONFIG.version}</span>
          </Link>
          {updateInfo && (
            <>
              <button
                type="button"
                onClick={() => setShowUpdateModal(true)}
                aria-label={`Update available: v${updateInfo.latestVersion}`}
                title={`Update available: v${updateInfo.latestVersion}`}
                className="sidebar-update-icon mx-3 mb-4 size-9 items-center justify-center rounded-brand text-text-muted hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-focus"
              >
                <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">system_update_alt</span>
              </button>
              <div className="sidebar-label mx-3 mb-4 flex flex-col gap-2 rounded-brand p-2">
                <span className="text-xs font-medium text-text-muted">
                  New version available: v{updateInfo.latestVersion}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowUpdateModal(true)}
                    className="h-8 px-2 rounded-brand border border-border bg-surface hover:bg-surface-2 text-text-main text-xs font-medium transition-colors focus-visible:outline-none focus-visible:shadow-focus"
                  >
                    Update now
                  </button>
                  <button
                    onClick={() => copy(INSTALL_CMD)}
                    title="Copy install command"
                    className="flex-1 text-left hover:opacity-80 transition-opacity min-w-0 rounded-brand focus-visible:outline-none focus-visible:shadow-focus"
                  >
                    {copied ? (
                      <span className="flex items-center gap-1 text-[11px] text-text-muted">
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">check</span>
                        Copied
                      </span>
                    ) : (
                      <code className="block text-[11px] text-text-muted font-mono truncate">{INSTALL_CMD}</code>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Navigation */}
        <nav aria-label="Main navigation" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3 custom-scrollbar">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={cn(
                "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                isActive(item.href)
                  ? "bg-surface-3 text-text-main"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sidebar-label text-sm">{item.label}</span>
            </Link>
          ))}

          {/* System section */}
          <div className="mt-auto flex flex-col gap-1 pt-8">
            <p className="sidebar-label px-3 text-xs text-text-subtle mb-3">
              System
            </p>

            {systemItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                  isActive(item.href)
                    ? "bg-surface-3 text-text-main"
                    : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                )}
              >
                <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="sidebar-label text-sm">{item.label}</span>
              </Link>
            ))}

            {/* Debug items (inside System section, before Settings) */}
            {debugItems.map((item) => {
              const show = item.href !== "/dashboard/translator" || enableTranslator;
              return show ? (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  aria-label={item.label}
                  title={item.label}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                    isActive(item.href)
                      ? "bg-surface-3 text-text-main"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
                >
                  <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="sidebar-label text-sm">{item.label}</span>
                </Link>
              ) : null;
            })}

            {/* Settings */}
            <Link
              href="/dashboard/profile"
              onClick={onClose}
              aria-label="Settings"
              title="Settings"
              aria-current={isActive("/dashboard/profile") ? "page" : undefined}
              className={cn(
                "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                isActive("/dashboard/profile")
                  ? "bg-surface-3 text-text-main"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                settings
              </span>
              <span className="sidebar-label text-sm">Settings</span>
            </Link>
          </div>
        </nav>

      </aside>


      {/* Update Confirmation Modal */}
      <ConfirmModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        onConfirm={handleUpdate}
        title="Update llmcheck"
        message={`Show install command for v${updateInfo?.latestVersion || ""}? You can copy it and shutdown to install manually.`}
        confirmText="Show Command"
        cancelText="Cancel"
        variant="primary"
      />

      {/* Disconnected / Updating Overlay */}
      {(isDisconnected || isUpdating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          {isUpdating ? (
            <ManualUpdatePanel
              latestVersion={updateInfo?.latestVersion}
              installCmd={INSTALL_CMD}
              copied={copied}
              onCopyAndShutdown={handleCopyAndShutdown}
              onCancel={handleCancelUpdate}
              countdown={shutdownCountdown}
              isDisconnected={isDisconnected}
            />
          ) : (
            <div className="w-full max-w-lg rounded-brand-lg border border-border bg-surface text-center text-text-main p-6 shadow-elevated">
              <div className="flex items-center justify-center text-danger mx-auto mb-4">
                <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">power_off</span>
              </div>
              <h2 className="text-[22px] font-semibold mb-2">Server Disconnected</h2>
              <p className="text-text-muted mb-6">The proxy server has been stopped.</p>
              <Button variant="secondary" onClick={() => globalThis.location.reload()}>
                Reload Page
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};

function ManualUpdatePanel({ latestVersion, installCmd, copied, onCopyAndShutdown, onCancel, countdown, isDisconnected }) {
  const isCountingDown = countdown > 0;
  return (
    <div className="w-full max-w-lg rounded-brand-lg bg-surface border border-border p-6 text-text-main shadow-elevated">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center text-text-muted">
          <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">content_copy</span>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Update llmcheck{latestVersion ? ` to v${latestVersion}` : ""}</h2>
          <p className="text-xs text-text-muted">
            {isDisconnected
              ? "Server stopped. Paste the command into a terminal to install."
              : isCountingDown
                ? `Command copied. Server will stop in ${countdown}s...`
                : "Click the button below to copy the install command and shutdown."}
          </p>
        </div>
      </div>

      <p className="text-sm text-text-muted mb-2">Install command:</p>
      <div className="w-full px-3 py-2 rounded-brand bg-surface-2 mb-4">
        <code className="text-xs font-mono text-text-main break-all">{installCmd}</code>
      </div>

      <ol className="text-xs text-text-muted space-y-1 list-decimal list-inside mb-4">
        <li>Click <strong>Copy & Shutdown</strong> below.</li>
        <li>Paste the command into your terminal and press Enter.</li>
        <li>Run <code className="px-1 rounded-brand bg-surface-2 text-text-main">9router</code> again after install.</li>
      </ol>

      {isDisconnected ? (
        <Button variant="secondary" fullWidth onClick={() => globalThis.location.reload()}>
          Reload Page
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isCountingDown}>
            Cancel
          </Button>
          <Button variant="primary" fullWidth onClick={onCopyAndShutdown} disabled={isCountingDown} icon={copied ? "check" : undefined}>
            {copied ? "Copied, shutting down..." : isCountingDown ? `Shutting down in ${countdown}s` : "Copy & Shutdown"}
          </Button>
        </div>
      )}
    </div>
  );
}

ManualUpdatePanel.propTypes = {
  latestVersion: PropTypes.string,
  installCmd: PropTypes.string.isRequired,
  copied: PropTypes.bool,
  onCopyAndShutdown: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  countdown: PropTypes.number,
  isDisconnected: PropTypes.bool,
};
