"use client";

import { useState, useEffect, useRef } from "react";
import { Card, Button, Toggle, Input, PageHeader } from "@/shared/components";
import Modal, { ConfirmModal } from "@/shared/components/Modal";
import LanguageSwitcher from "@/shared/components/LanguageSwitcher";
import { useTheme } from "@/shared/hooks/useTheme";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG } from "@/shared/constants/config";
import { LOCALE_COOKIE, LOCALE_NAMES, normalizeLocale } from "@/i18n/config";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : "en";
  return normalizeLocale(value);
}

export default function ProfilePage() {
  const { theme, setTheme } = useTheme();
  const [locale, setLocale] = useState(() => getLocaleFromCookie());
  const [langOpen, setLangOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [passwords, setPasswords] = useState({ current: "", new: "", confirm: "" });
  const [passStatus, setPassStatus] = useState({ type: "", message: "" });
  const [passLoading, setPassLoading] = useState(false);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbStatus, setDbStatus] = useState({ type: "", message: "" });
  const [dbAuth, setDbAuth] = useState({ open: false, mode: "", password: "" });
  const pendingImportRef = useRef(null);
  const importFileRef = useRef(null);

  const [isRemoteHost, setIsRemoteHost] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined")
      setIsRemoteHost(!["localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        setSettings(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to fetch settings:", err);
        setLoading(false);
      });
  }, []);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passwords.new !== passwords.confirm) {
      setPassStatus({ type: "error", message: "Passwords do not match" });
      return;
    }

    setPassLoading(true);
    setPassStatus({ type: "", message: "" });

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwords.current,
          newPassword: passwords.new,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setPassStatus({ type: "success", message: "Password updated successfully" });
        setPasswords({ current: "", new: "", confirm: "" });
      } else {
        setPassStatus({ type: "error", message: data.error || "Failed to update password" });
      }
    } catch (err) {
      setPassStatus({ type: "error", message: "An error occurred" });
    } finally {
      setPassLoading(false);
    }
  };

  const updateRequireLogin = async (requireLogin) => {
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requireLogin }),
      });
      if (res.ok) {
        setSettings(prev => ({ ...prev, requireLogin }));
      }
    } catch (err) {
      console.error("Failed to update require login:", err);
    }
  };

  const updateObservabilityEnabled = async (enabled) => {
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enableObservability: enabled }),
      });
      if (res.ok) {
        setSettings(prev => ({ ...prev, enableObservability: enabled }));
      }
    } catch (err) {
      console.error("Failed to update enableObservability:", err);
    }
  };

  const reloadSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      if (!res.ok) return;
      const data = await res.json();
      setSettings(data);
    } catch (err) {
      console.error("Failed to reload settings:", err);
    }
  };

  const handleExportDatabase = async (password) => {
    setDbLoading(true);
    setDbStatus({ type: "", message: "" });
    try {
      const res = await fetch("/api/settings/database", {
        headers: { "x-9r-password": password },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to export database");
      }

      const payload = await res.json();
      const content = JSON.stringify(payload, null, 2);
      const blob = new Blob([content], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const stamp = new Date().toISOString().replace(/[.:]/g, "-");
      anchor.href = url;
      anchor.download = `momana-backup-${stamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setDbStatus({ type: "success", message: "Database backup downloaded" });
    } catch (err) {
      setDbStatus({ type: "error", message: err.message || "Failed to export database" });
    } finally {
      setDbLoading(false);
    }
  };

  const handleImportDatabase = (event) => {
    const file = event.target.files?.[0];
    if (importFileRef.current) importFileRef.current.value = "";
    if (!file) return;
    pendingImportRef.current = file;
    setDbStatus({ type: "", message: "" });
    setDbAuth({ open: true, mode: "import", password: "" });
  };

  const runImportDatabase = async (password) => {
    const file = pendingImportRef.current;
    if (!file) return;
    setDbLoading(true);
    try {
      const raw = await file.text();
      const payload = JSON.parse(raw);

      const res = await fetch("/api/settings/database", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to import database");
      }

      await reloadSettings();
      setDbStatus({ type: "success", message: "Database imported successfully" });
    } catch (err) {
      setDbStatus({ type: "error", message: err.message || "Invalid backup file" });
    } finally {
      pendingImportRef.current = null;
      setDbLoading(false);
    }
  };

  // Confirm password modal, then run export or import.
  const handleDbAuthConfirm = async () => {
    const { mode, password } = dbAuth;
    setDbAuth({ open: false, mode: "", password: "" });
    if (mode === "export") await handleExportDatabase(password);
    else if (mode === "import") await runImportDatabase(password);
  };

  const observabilityEnabled = settings.enableObservability === true;

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try {
      await fetch("/api/version/shutdown", { method: "POST" });
    } catch (e) {
      // Expected to fail as server shuts down; ignore error
    }
    setIsShuttingDown(false);
    setShutdownOpen(false);
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        window.location.assign("/login");
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  return (
    <div className="w-full min-w-0">
      <PageHeader title="Settings" subtitle="Manage appearance, data, and dashboard security." />
      <div className="flex flex-col gap-6">
        {/* Appearance & Language */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold text-text-main">Appearance &amp; Language</h2>
            <p className="max-w-prose text-xs text-text-muted mt-0.5">
              Customize how the dashboard looks and which language it uses.
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-6 divide-y divide-border-subtle">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Theme</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">Switch between light, dark, or system appearance.</p>
              </div>
              <div className="inline-flex p-1 rounded-lg bg-field border border-border w-full sm:w-auto shrink-0">
                {["light", "dark", "system"].map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTheme(option)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 px-3 py-1 rounded-[4px] font-medium transition-colors flex-1 sm:flex-initial cursor-pointer",
                      theme === option
                        ? "bg-surface text-text-main"
                        : "text-text-muted hover:text-text-main"
                    )}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {option === "light" ? "light_mode" : option === "dark" ? "dark_mode" : "contrast"}
                    </span>
                    <span className="capitalize text-xs">{option}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Display language</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">Interface language for navigation and labels.</p>
              </div>
              <button
                type="button"
                onClick={() => setLangOpen(true)}
                className="inline-flex h-8 items-center justify-between gap-2 rounded-[6px] border border-border bg-surface-2 px-3 text-xs font-medium text-text-main hover:border-brand-500/50 hover:bg-surface-3 transition-colors cursor-pointer sm:w-auto"
                data-i18n-skip="true"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-text-muted">translate</span>
                  <span>{LOCALE_NAMES[locale] || locale.toUpperCase()}</span>
                </span>
                <span className="material-symbols-outlined text-[16px] text-text-muted">expand_more</span>
              </button>
            </div>
          </div>
        </section>

        {/* Data & Storage */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold text-text-main">Data &amp; Storage</h2>
            <p className="max-w-prose text-xs text-text-muted mt-0.5">
              {isRemoteHost ? "Remote instance storage and portable JSON backups." : "LocalMode SQLite database stored on this machine."}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-6 divide-y divide-border-subtle">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-text-main">Database Location</p>
              <code className="text-xs text-text-muted font-mono break-all">~/.momana/db/data.sqlite</code>
            </div>

            <div className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Database Backup</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">Export or restore provider connections, combos, and settings.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="download"
                  onClick={() => setDbAuth({ open: true, mode: "export", password: "" })}
                  loading={dbLoading}
                >
                  Download Backup
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="upload"
                  onClick={() => importFileRef.current?.click()}
                  disabled={dbLoading}
                >
                  Import Backup
                </Button>
                <input
                  ref={importFileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportDatabase}
                />
              </div>
            </div>
            {dbStatus.message && (
              <p className={`pt-2 text-xs ${dbStatus.type === "error" ? "text-danger" : "text-success"}`}>
                {dbStatus.message}
              </p>
            )}
          </div>
        </section>

        {/* Security & Observability */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold text-text-main">Security &amp; Diagnostics</h2>
            <p className="max-w-prose text-xs text-text-muted mt-0.5">
              Control dashboard authentication and request logging.
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-6 divide-y divide-border-subtle">
            <div className="flex items-start sm:items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-text-main">Require login</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">
                  When ON, dashboard requires password. When OFF, access without login.
                </p>
              </div>
              <Toggle
                checked={settings.requireLogin === true}
                onChange={() => updateRequireLogin(!settings.requireLogin)}
                disabled={loading}
              />
            </div>

            {settings.requireLogin === true && (
              <form onSubmit={handlePasswordChange} className="flex flex-col gap-3 pt-3">
                {settings.hasPassword && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-text-main">Current Password</label>
                    <Input
                      type="password"
                      placeholder="Enter current password"
                      value={passwords.current}
                      onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                      required
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-text-main">New Password</label>
                    <Input
                      type="password"
                      placeholder="Enter new password"
                      value={passwords.new}
                      onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-text-main">Confirm New Password</label>
                    <Input
                      type="password"
                      placeholder="Confirm new password"
                      value={passwords.confirm}
                      onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                      required
                    />
                  </div>
                </div>

                {passStatus.message && (
                  <p className={`text-xs ${passStatus.type === "error" ? "text-danger" : "text-success"}`}>
                    {passStatus.message}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="primary" size="sm" loading={passLoading}>
                    {settings.hasPassword ? "Update Password" : "Set Password"}
                  </Button>
                </div>
              </form>
            )}

            <div className="flex items-start sm:items-center justify-between gap-4 pt-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-text-main">Enable Observability</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">
                  Record request details for inspection in the logs view.
                </p>
              </div>
              <Toggle
                checked={observabilityEnabled}
                onChange={updateObservabilityEnabled}
                disabled={loading}
              />
            </div>
          </div>
        </section>

        {/* Instance & Session Controls */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold text-text-main">Session &amp; Process</h2>
            <p className="max-w-prose text-xs text-text-muted mt-0.5">
              Sign out of this browser or stop the local proxy server.
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-6 divide-y divide-border-subtle">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Session</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">Sign out of the dashboard on this device.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon="logout"
                onClick={handleLogout}
                className="w-full sm:w-auto shrink-0"
              >
                Logout
              </Button>
            </div>

            <div className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">Stop Proxy Server</p>
                <p className="max-w-prose text-xs text-text-muted mt-0.5">Gracefully terminate the running Momana process.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon="power_settings_new"
                onClick={() => setShutdownOpen(true)}
                className="w-full sm:w-auto shrink-0 text-danger hover:bg-danger/10 hover:text-danger"
              >
                Shutdown
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-text-muted">
            <span className="tabular-nums">{APP_CONFIG.name} v{APP_CONFIG.version}</span>
            <span>{isRemoteHost ? "Remote Mode" : "Local Mode · All data stored on your machine"}</span>
          </div>
        </section>
      </div>

      <LanguageSwitcher
        hideTrigger
        isOpen={langOpen}
        onClose={(next) => {
          setLangOpen(false);
          setLocale(next);
        }}
      />
      <ConfirmModal
        isOpen={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        onConfirm={handleShutdown}
        title="Close Proxy"
        message="Are you sure you want to close the proxy server?"
        confirmText="Close"
        cancelText="Cancel"
        variant="danger"
        loading={isShuttingDown}
      />

      <Modal
        isOpen={dbAuth.open}
        onClose={() => setDbAuth({ open: false, mode: "", password: "" })}
        title="Confirm Password"
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDbAuth({ open: false, mode: "", password: "" })} disabled={dbLoading}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleDbAuthConfirm} loading={dbLoading} disabled={!dbAuth.password}>
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-text-muted mb-3 text-sm">
          Enter your current password to {dbAuth.mode === "export" ? "export" : "import"} the database.
        </p>
        <Input
          type="password"
          value={dbAuth.password}
          onChange={(e) => setDbAuth((s) => ({ ...s, password: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter" && dbAuth.password) handleDbAuthConfirm(); }}
          placeholder="Current password"
          autoFocus
        />
      </Modal>
    </div>
  );
}
