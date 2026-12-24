"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import { Badge, Card, Button, Input, Modal, CardSkeleton, Toggle, ConfirmModal, PageHeader } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  TUNNEL_BENEFITS,
  TUNNEL_PING_INTERVAL_MS,
  TUNNEL_PING_MAX_MS,
  STATUS_POLL_FAST_MS,
  REACHABLE_MISS_THRESHOLD,
  CLIENT_PING_FAST_MS,
} from "./endpointConstants";
import { clientPingUrl, clientPingAny } from "./endpointPing";
import useSettingsStore from "@/store/settingsStore";
import EndpointRow from "./components/EndpointRow";
import StatusAlert from "./components/StatusAlert";
import Tooltip from "./components/Tooltip";
import SecurityWarning from "./components/SecurityWarning";
import KeyAccessControls from "./components/KeyAccessControls";
import QuickStartCard from "./components/QuickStartCard";
import { fetchExposureBlocker, getExposureBlocker } from "./exposure";
import { useNotificationStore } from "@/store/notificationStore";
export default function APIPageClient({ machineId }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [endpointMode, setEndpointMode] = useState("local");
  const [expandedKey, setExpandedKey] = useState(null);
  const [gatewayOnline, setGatewayOnline] = useState(false);

  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [requireApiKey, setRequireApiKey] = useState(false);
  const [requireLogin, setRequireLogin] = useState(true);
  const [hasPassword, setHasPassword] = useState(true);
 const [tunnelDashboardAccess, setTunnelDashboardAccess] = useState(false);

 // Cloudflare Tunnel state
  const [tunnelChecking, setTunnelChecking] = useState(true);
  const [tunnelEnabled, setTunnelEnabled] = useState(false);
  const [tunnelReachable, setTunnelReachable] = useState(false);
  const [tunnelUrl, setTunnelUrl] = useState("");
  const [tunnelPublicUrl, setTunnelPublicUrl] = useState("");
  const [tunnelLoading, setTunnelLoading] = useState(false);
  const [tunnelProgress, setTunnelProgress] = useState("");
  const [tunnelStatus, setTunnelStatus] = useState(null);
  const [showEnableTunnelModal, setShowEnableTunnelModal] = useState(false);
  const [showDisableTunnelModal, setShowDisableTunnelModal] = useState(false);

  // Tailscale state
  const [tsEnabled, setTsEnabled] = useState(false);
  const [tsReachable, setTsReachable] = useState(false);
  const [tsUrl, setTsUrl] = useState("");
  const [tsLoading, setTsLoading] = useState(false);
  const [tsProgress, setTsProgress] = useState("");
  const [tsStatus, setTsStatus] = useState(null);
  const [tsAuthUrl, setTsAuthUrl] = useState("");
  const [tsAuthLabel, setTsAuthLabel] = useState("");
  const [tsInstalled, setTsInstalled] = useState(null); // null=checking, true/false
  const [tsInstalling, setTsInstalling] = useState(false);
  const [tsInstallLog, setTsInstallLog] = useState([]);
  const [tsSudoPassword, setTsSudoPassword] = useState("");
  const [tsConnecting, setTsConnecting] = useState(false);
  const [showTsModal, setShowTsModal] = useState(false);
  const [showDisableTsModal, setShowDisableTsModal] = useState(false);
  const tsLogRef = useRef(null);
  const exposureCheckRef = useRef(false);
  // A run id, so starting again cannot revive a stopped loop.
  const tsRunRef = useRef(0);

  // Debounce reachable=false: server may briefly return false during background refresh.
  // Only flip UI to "reconnecting" after N consecutive misses to avoid spinner flicker.
  const tunnelMissRef = useRef(0);
  const tsMissRef = useRef(0);
  // Browser-side reachable cache (independent of backend DNS quirks)
  const tunnelClientReachableRef = useRef(false);
  const tsClientReachableRef = useRef(false);
  // Track whether reachable=true was ever observed in this session.
  // Distinguishes "Checking..." (initial cold cache) from "Reconnecting..." (lost connection).
  const tunnelEverReachableRef = useRef(false);
  const tsEverReachableRef = useRef(false);
  const [tunnelEverReachable, setTunnelEverReachable] = useState(false);
  const [tsEverReachable, setTsEverReachable] = useState(false);

  // API key visibility toggle state
  const [visibleKeys, setVisibleKeys] = useState(new Set());

  // Client-side local/remote detection (UI hint only, not a security gate)
  const [isRemoteHost, setIsRemoteHost] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined")
      setIsRemoteHost(!["localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  }, []);

  const { copied, copy } = useCopyToClipboard();

  // Security gate: block remote exposure while dashboard uses default password or login is off.
  const isLoginUnsafe = settingsLoaded && (!requireLogin || !hasPassword);
  const loginBlocker = getExposureBlocker({ settingsLoaded, requireLogin, hasPassword, requireApiKey: true });
  const announcedDefaultKey = useRef(false);

  // Auto-scroll install log
  useEffect(() => {
    if (tsLogRef.current) tsLogRef.current.scrollTop = tsLogRef.current.scrollHeight;
  }, [tsInstallLog]);

  useEffect(() => {
    fetchData();
    loadSettings();
  }, []);

  // Status poll: only while degraded (not yet reachable). Stop once healthy to avoid spam.
  // Visibility re-check: refresh once when tab becomes visible.
  useEffect(() => {
    const anyEnabled = tunnelEnabled || tsEnabled;
    if (!anyEnabled) return;
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    const allHealthy = tunnelHealthy && tsHealthy;
    const onVisible = () => { if (!document.hidden) syncTunnelStatus(); };
    document.addEventListener("visibilitychange", onVisible);
    if (allHealthy) return () => document.removeEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => { if (!document.hidden) syncTunnelStatus(); }, STATUS_POLL_FAST_MS);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tunnelEnabled, tsEnabled, tunnelReachable, tsReachable]);

  // Browser-side periodic ping: probes tunnel/tailscale URLs directly so UI stays
  // "reachable" even when backend DNS (1.1.1.1) hiccups on *.ts.net or *.trycloudflare.com.
  // Adaptive: slow when healthy, fast when degraded; pause when tab hidden.
  useEffect(() => {
    const probeBoth = async () => {
      if (document.hidden) return;
      if (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) {
        const ok = await clientPingAny(tunnelPublicUrl, tunnelUrl);
        tunnelClientReachableRef.current = ok;
        if (ok) { tunnelMissRef.current = 0; setTunnelReachable(true); if (!tunnelEverReachableRef.current) { tunnelEverReachableRef.current = true; setTunnelEverReachable(true); } }
        else { tunnelMissRef.current += 1; if (tunnelMissRef.current >= REACHABLE_MISS_THRESHOLD) setTunnelReachable(false); }
      } else {
        tunnelClientReachableRef.current = false;
      }
      if (tsEnabled && tsUrl) {
        const ok = await clientPingUrl(tsUrl);
        tsClientReachableRef.current = ok;
        if (ok) { tsMissRef.current = 0; setTsReachable(true); if (!tsEverReachableRef.current) { tsEverReachableRef.current = true; setTsEverReachable(true); } }
        else { tsMissRef.current += 1; if (tsMissRef.current >= REACHABLE_MISS_THRESHOLD) setTsReachable(false); }
      } else {
        tsClientReachableRef.current = false;
      }
    };
    const anyEnabled = (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) || (tsEnabled && tsUrl);
    if (!anyEnabled) return;
    probeBoth();
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    if (tunnelHealthy && tsHealthy) return;
    const id = setInterval(probeBoth, CLIENT_PING_FAST_MS);
    return () => clearInterval(id);
  }, [tunnelEnabled, tunnelUrl, tunnelPublicUrl, tsEnabled, tsUrl, tunnelReachable, tsReachable]);

  // Client-side reachable only (server no longer probes; watchdog handles backend health).
  // Miss-debounce: only flip to false after N consecutive misses.
  const updateReachable = useCallback((_unused, clientRef, missRef, setter, everRef, everSetter) => {
    const reachable = clientRef.current;
    if (reachable) {
      missRef.current = 0;
      setter(true);
      if (!everRef.current) {
        everRef.current = true;
        everSetter(true);
      }
    } else {
      missRef.current += 1;
      if (missRef.current >= REACHABLE_MISS_THRESHOLD) setter(false);
    }
  }, []);

  // Trust user intent (settingsEnabled): UI stays "enabled" while watchdog restarts process
  const syncTunnelStatus = async () => {
    try {
      const statusRes = await fetch("/api/tunnel/status", { cache: "no-store" });
      if (!statusRes.ok) return;
      const data = await statusRes.json();
      setGatewayOnline(true);
      const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
      const tUrl = data.tunnel?.tunnelUrl || "";
      setTunnelUrl(tUrl);
      setTunnelPublicUrl(data.tunnel?.publicUrl || "");
      setTunnelEnabled(tEnabled);
      updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

      const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
      const tsUrlVal = data.tailscale?.tunnelUrl || "";
      setTsUrl(tsUrlVal);
      setTsEnabled(tsEn);
      updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
    } catch { /* ignore poll errors */ }
  };

  const loadSettings = async () => {
    setTunnelChecking(true);
    try {
      const [settingsData, statusRes] = await Promise.all([
        useSettingsStore.getState().fetchSettings({ force: true }),
        fetch("/api/tunnel/status", { cache: "no-store" }).catch(() => null)
      ]);
      if (settingsData) {
        setRequireApiKey(settingsData.requireApiKey || false);
        setRequireLogin(settingsData.requireLogin !== false);
        setHasPassword(settingsData.hasPassword || false);
        setTunnelDashboardAccess(settingsData.tunnelDashboardAccess || false);
        setSettingsLoaded(true);
      }
      if (statusRes?.ok) {
        const data = await statusRes.json();
        setGatewayOnline(true);
        const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
        const tUrl = data.tunnel?.tunnelUrl || "";
        setTunnelUrl(tUrl);
        setTunnelPublicUrl(data.tunnel?.publicUrl || "");
        setTunnelEnabled(tEnabled);
        updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

        const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
        const tsUrlVal = data.tailscale?.tunnelUrl || "";
        setTsUrl(tsUrlVal);
        setTsEnabled(tsEn);
        updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
      }
    } catch (error) {
      console.log("Error loading settings:", error);
    } finally {
      setTunnelChecking(false);
    }
  };

  const handleTunnelDashboardAccess = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ tunnelDashboardAccess: value });
      if (updated) setTunnelDashboardAccess(value);
    } catch (error) {
      console.log("Error updating tunnelDashboardAccess:", error);
    }
  };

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

  // u2500u2500u2500 Cloudflare Tunnel handlers
  // Ping tunnel health until reachable. Race multiple URLs (shortlink + direct) — 1 OK is enough.
  const pingTunnelHealth = async (...urls) => {
    setTunnelLoading(true);
    setTunnelProgress("Waiting for tunnel ready...");
    const targets = urls.filter(Boolean).map((u) => `${u}/api/health`);
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      const ok = await Promise.any(targets.map(async (h) => {
        const p = await fetch(h, { mode: "cors", cache: "no-store" });
        if (p.ok) return true;
        throw new Error("not ready");
      })).catch(() => false);
      if (ok) {
        setTunnelEnabled(true);
        setTunnelLoading(false);
        setTunnelProgress("");
        return true;
      }
      // Every 5 pings (~10s), check if backend process still alive
      if ((Date.now() - start) % 10000 < TUNNEL_PING_INTERVAL_MS) {
        try {
          const statusRes = await fetch("/api/tunnel/status");
          if (statusRes.ok) {
            const status = await statusRes.json();
            if (!status.tunnel?.enabled) {
              setTunnelStatus({ type: "error", message: "Tunnel process stopped unexpectedly." });
              setTunnelLoading(false);
              setTunnelProgress("");
              return false;
            }
          }
        } catch { /* ignore */ }
      }
    }
    setTunnelStatus({ type: "error", message: "Tunnel created but not reachable. Please try again." });
    setTunnelLoading(false);
    setTunnelProgress("");
    return false;
  };

  const handleEnableTunnel = async () => {
    setShowEnableTunnelModal(false);
    setTunnelLoading(true);
    setTunnelStatus(null);
    setTunnelProgress("Checking security settings...");
    const blocker = await fetchExposureBlocker();
    if (blocker) {
      setTunnelStatus({ type: "error", message: `Security required: ${blocker}` });
      setTunnelLoading(false);
      setTunnelProgress("");
      return;
    }
    setTunnelProgress("Creating tunnel...");

    // Poll download progress while enable request is pending
    let polling = true;
    const pollProgress = async () => {
      while (polling) {
        try {
          const r = await fetch("/api/tunnel/status");
          if (r.ok) {
            const s = await r.json();
            if (s.download?.downloading) {
              setTunnelProgress(`Downloading cloudflared... ${s.download.progress}%`);
            } else if (polling) {
              setTunnelProgress("Creating tunnel...");
            }
          }
        } catch { /* ignore */ }
        await new Promise((r) => setTimeout(r, 1000));
      }
    };
    pollProgress();

    try {
      const res = await fetch("/api/tunnel/enable", { method: "POST" });
      polling = false;
      const data = await res.json();
      if (!res.ok) {
        setTunnelStatus({ type: "error", message: data.error || "Failed to enable tunnel" });
        return;
      }

      const url = data.tunnelUrl;
      if (!url) {
        setTunnelStatus({ type: "error", message: "No tunnel URL returned" });
        return;
      }

      setTunnelUrl(url);
      setTunnelPublicUrl(data.publicUrl || "");
      await pingTunnelHealth(data.publicUrl, url);
    } catch (error) {
      setTunnelStatus({ type: "error", message: error.message });
    } finally {
      polling = false;
      setTunnelLoading(false);
      setTunnelProgress("");
    }
  };

  const handleDisableTunnel = async () => {
    setTunnelLoading(true);
    setTunnelStatus(null);
    try {
      const res = await fetch("/api/tunnel/disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTunnelEnabled(false);
        setTunnelUrl("");
        setShowDisableTunnelModal(false);
        setTunnelStatus({ type: "success", message: "Tunnel disabled" });
      } else {
        setTunnelStatus({ type: "error", message: data.error || "Failed to disable tunnel" });
      }
    } catch (error) {
      setTunnelStatus({ type: "error", message: error.message });
    } finally {
      setTunnelLoading(false);
    }
  };

  // u2500u2500u2500 Tailscale handlers
  const checkTailscaleInstalled = async () => {
    setTsInstalled(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-check");
      if (res.ok) {
        const data = await res.json();
        setTsInstalled(data.installed);
        return data;
      }
    } catch { /* ignore */ }
    setTsInstalled(false);
    return { installed: false };
  };

  const handleInstallTailscale = async () => {
    setTsInstalling(true);
    setTsStatus(null);
    setTsInstallLog([]);
    try {
      const res = await fetch("/api/tunnel/tailscale-install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sudoPassword: tsSudoPassword }),
      });
      setTsSudoPassword("");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const lines = part.split("\n");
          let event = "progress";
          let data = null;
          for (const line of lines) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            if (line.startsWith("data: ")) {
              try { data = JSON.parse(line.slice(6)); } catch { /* skip */ }
            }
          }
          if (!data) continue;
          if (event === "progress") {
            setTsInstallLog((prev) => [...prev.slice(-50), data.message]);
          } else if (event === "done") {
            setTsInstalled(true);
            setTsInstalling(false);
            setShowTsModal(false);
            handleConnectTailscale();
            return;
          } else if (event === "error") {
            setTsStatus({ type: "error", message: data.error || "Install failed" });
          }
        }
      }
    } catch (e) {
      setTsStatus({ type: "error", message: e.message });
    } finally {
      setTsInstalling(false);
    }
  };

  // Ping Tailscale health until reachable
  const pingTsHealth = async (url) => {
    setTsProgress("Waiting for Tailscale ready...");
    const healthUrl = `${url}/api/health`;
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      try {
        const ping = await fetch(healthUrl, { mode: "no-cors", cache: "no-store" });
        if (ping.ok || ping.type === "opaque") return true;
      } catch { /* not ready yet */ }
    }
    return false;
  };

  // Show inline login button instead of auto-opening popup (browsers block popups
  // opened after async work because the user gesture is lost).
  const requestUserAuth = (url, label) => {
    setTsAuthUrl(url);
    setTsAuthLabel(label);
  };

  const clearUserAuth = () => {
    setTsAuthUrl("");
    setTsAuthLabel("");
  };

  // The only way to start Funnel. Resolves to null when the run was stopped.
  const postTailscaleEnable = async (run) => {
    const blocker = await fetchExposureBlocker();
    if (tsRunRef.current !== run) return null;
    if (blocker) return { res: { ok: false }, data: { error: `Security required: ${blocker}` } };
    const res = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
    const data = await res.json();
    // Recorded even after Stop: Funnel is live, so the user must be able to disable it.
    if (res.ok && data.success) {
      setTsUrl(data.tunnelUrl || "");
      setTsEnabled(true);
    }
    return tsRunRef.current === run ? { res, data } : null;
  };

  const handleConnectTailscale = async () => {
    const run = ++tsRunRef.current;
    const stopped = () => tsRunRef.current !== run;
    setShowTsModal(false);
    setTsConnecting(true);
    setTsLoading(true);
    setTsStatus(null);
    setTsProgress("Connecting...");
    clearUserAuth();
    try {
      const first = await postTailscaleEnable(run);
      if (!first) return;
      const { res, data } = first;

      if (res.ok && data.success) {
        const reachable = await pingTsHealth(data.tunnelUrl);
        if (stopped()) return;
        setTsStatus(reachable ? null : { type: "warning", message: "Connected but not reachable yet." });
        return;
      }

      if (data.needsLogin && data.authUrl) {
        requestUserAuth(data.authUrl, "Open Login Page");
        setTsProgress("Login required — click \"Open Login Page\" to continue");
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 3000));
          if (stopped()) return;
          try {
            const r2 = await fetch("/api/tunnel/tailscale-check");
            if (stopped()) return;
            if (r2.ok) {
              const check = await r2.json();
              if (stopped()) return;
              if (check.loggedIn) {
                clearUserAuth();
                setTsProgress("Starting funnel...");
                const second = await postTailscaleEnable(run);
                if (!second) return;
                const { res: res2, data: data2 } = second;
                if (res2.ok && data2.success) {
                  const ok2 = await pingTsHealth(data2.tunnelUrl);
                  if (stopped()) return;
                  setTsStatus(ok2 ? null : { type: "warning", message: "Connected but not reachable yet." });
                } else if (data2.funnelNotEnabled && data2.enableUrl) {
                  await pollFunnelEnable(data2.enableUrl, run);
                } else {
                  setTsStatus({ type: "error", message: data2.error || "Failed to start funnel" });
                }
                return;
              }
            }
          } catch { /* retry */ }
          if (stopped()) return;
        }
        clearUserAuth();
        setTsStatus({ type: "error", message: "Login timed out. Please try again." });
        return;
      }

      if (data.funnelNotEnabled && data.enableUrl) {
        await pollFunnelEnable(data.enableUrl, run);
        return;
      }

      setTsStatus({ type: "error", message: data.error || "Failed to connect" });
    } catch (error) {
      if (!stopped()) setTsStatus({ type: "error", message: error.message });
    } finally {
      // A stopped run must not reset the state of the run that replaced it.
      if (!stopped()) {
        setTsLoading(false);
        setTsConnecting(false);
        setTsProgress("");
        clearUserAuth();
      }
    }
  };

  const pollFunnelEnable = async (enableUrl, run) => {
    const stopped = () => tsRunRef.current !== run;
    requestUserAuth(enableUrl, "Open Funnel Settings");
    setTsProgress("Click \"Open Funnel Settings\" to enable Funnel...");
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      if (stopped()) return;
      try {
        const out = await postTailscaleEnable(run);
        if (!out) return;
        const { res, data } = out;
        if (res.ok && data.success) {
          clearUserAuth();
          const ok3 = await pingTsHealth(data.tunnelUrl);
          if (stopped()) return;
          setTsStatus(ok3 ? null : { type: "warning", message: "Connected but not reachable yet." });
          return;
        }
        if (data.funnelNotEnabled) continue;
        if (data.error) {
          clearUserAuth();
          setTsStatus({ type: "error", message: data.error });
          return;
        }
      } catch { /* retry */ }
      if (stopped()) return;
    }
    clearUserAuth();
    setTsStatus({ type: "error", message: "Timed out waiting for Funnel to be enabled." });
  };

  const handleDisableTailscale = async () => {
    setTsLoading(true);
    setTsStatus(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTsEnabled(false);
        setTsUrl("");
        setShowDisableTsModal(false);
        setTsStatus({ type: "success", message: "Tailscale disabled" });
      } else {
        setTsStatus({ type: "error", message: data.error || "Failed to disable Tailscale" });
      }
    } catch (e) {
      setTsStatus({ type: "error", message: e.message });
    } finally {
      setTsLoading(false);
    }
  };

  const handleOpenTsModal = async () => {
    setTsStatus(null);
    setTsInstallLog([]);
    const data = await checkTailscaleInstalled();
    // Settings may have changed during the check.
    const blocker = await fetchExposureBlocker();
    if (blocker) {
      setTsStatus({ type: "error", message: `Security required: ${blocker}` });
      return;
    }
    if (data?.installed && data?.hasCachedPassword) {
      handleConnectTailscale();
    } else {
      setShowTsModal(true);
    }
  };

  // Every user click that starts Tunnel or Tailscale goes through these two.
  const requestEnable = async (setStatus, proceed) => {
    if (exposureCheckRef.current) return;
    exposureCheckRef.current = true;
    try {
      const blocker = await fetchExposureBlocker();
      if (blocker) setStatus({ type: "error", message: `Security required: ${blocker}` });
      else await proceed();
    } finally {
      exposureCheckRef.current = false;
    }
  };

  const requestEnableTunnel = () => requestEnable(setTunnelStatus, () => {
    setTunnelStatus(null);
    setShowEnableTunnelModal(true);
  });

  const requestEnableTailscale = () => requestEnable(setTsStatus, handleOpenTsModal);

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

  const modes = [
    { id: "local", label: "Local", url: baseUrl, copyId: "local_url" },
    { id: "tunnel", label: "Tunnel", url: tunnelEnabled && !tunnelLoading && tunnelReachable && (tunnelPublicUrl || tunnelUrl) ? `${tunnelPublicUrl || tunnelUrl}/v1` : "", copyId: "tunnel_url" },
    { id: "tailscale", label: "Tailscale", url: tsEnabled && !tsLoading && tsReachable && tsUrl ? `${tsUrl}/v1` : "", copyId: "ts_url" },
  ];
  const selectedEndpoint = modes.find(({ id }) => id === endpointMode);
  const online = endpointMode === "local" ? gatewayOnline : !!selectedEndpoint.url;
  // While a service is on or starting it has no URL yet, so offering Enable would be wrong.
  const canEnable = {
    tunnel: !(tunnelEnabled || tunnelLoading || tunnelChecking),
    tailscale: !(tsEnabled || tsLoading || tsConnecting || tunnelChecking),
  }[endpointMode];

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="lg:col-span-2 [&>div]:mb-0">
        <PageHeader
          title="Endpoint & Key"
          subtitle="Manage your OpenAI-compatible /v1 gateway endpoint, tunnel access, and API keys."
        />
      </div>
      <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:gap-6 sm:p-6 lg:col-start-1 lg:row-start-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-xl font-semibold text-text-main">API Endpoint</h2>
          <span role="status">
            <Badge variant={online ? "success" : tunnelChecking ? "neutral" : "warning"} dot size="lg">
              {online ? "Online" : tunnelChecking ? "Checking..." : "Unavailable"}
            </Badge>
          </span>
        </div>
        <div className="@container min-w-0 rounded-xl sm:bg-surface-2 sm:p-3">
          <div className="flex min-w-0 flex-col gap-3 @min-[31rem]:flex-row @min-[31rem]:items-center @min-[31rem]:gap-2">
            <EndpointRow
              label={selectedEndpoint.label}
              url={selectedEndpoint.url}
              copyId={selectedEndpoint.copyId}
              copied={copied}
              onCopy={copy}
              action={canEnable ? (
                <Button size="sm" variant="secondary" aria-label={`Enable ${selectedEndpoint.label}`} onClick={() => (endpointMode === "tunnel" ? requestEnableTunnel() : requestEnableTailscale())}>Enable</Button>
              ) : null}
            />
            <div role="group" aria-label="Endpoint URL to display" className="grid shrink-0 grid-cols-3 gap-1 rounded-lg border border-border bg-field p-1 @min-[31rem]:gap-0">
              {modes.map(({ id, label }) => (
                <Button
                  key={id}
                  type="button"
                  size="sm"
                  variant={endpointMode === id ? "primary" : "ghost"}
                  aria-pressed={endpointMode === id}
                  className="px-2"
                  onClick={() => setEndpointMode(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* Pre-enable security gate banner */}
        {isLoginUnsafe && !tunnelEnabled && !tsEnabled && (
          <SecurityWarning
            message={loginBlocker}
            action={{ label: "Open settings", href: "/dashboard/profile" }}
          />
        )}

        {/* Security warnings when tunnel or tailscale is active */}
        {(tunnelEnabled || tsEnabled) && (
          <div className="flex flex-col gap-2">
            {!requireApiKey && (
              <SecurityWarning
                message="Require API key is disabled — your endpoint is publicly accessible without authentication."
                action={{ label: "Enable", href: "#require-api-key" }}
              />
            )}
            {(!requireLogin || !hasPassword) && (
              <SecurityWarning
                message={
                  !requireLogin
                    ? "Require login is disabled — anyone can access your dashboard via tunnel."
                    : "Dashboard uses the default password — change it in Profile settings."
                }
                action={{
                  label: !requireLogin ? "Enable" : "Change password",
                  href: "/dashboard/profile",
                }}
              />
            )}
          </div>
        )}
        {isRemoteHost && !requireApiKey && (
          <SecurityWarning message="Endpoint is exposed without an API key." />
        )}
        {(tunnelStatus || (tsStatus && !showTsModal)) && (
          <div role="status" className="flex flex-col gap-2">
            {tunnelStatus && <StatusAlert status={tunnelStatus} />}
            {tsStatus && !showTsModal && <StatusAlert status={tsStatus} />}
          </div>
        )}

        <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-4">
          {/* Cloudflare Tunnel */}
          <SettingTile title="Tunnel" description="Expose the local gateway via an encrypted public URL.">
            {tunnelEnabled && !tunnelLoading ? (
              <>
                {!tunnelReachable && (
                  <StatusText tone="warning">
                    {tunnelEverReachable ? "Tunnel reconnecting..." : "Tunnel checking..."}
                  </StatusText>
                )}
                <IconButton
                  icon="power_settings_new"
                  label="Disable Tunnel"
                  tone="danger"
                  onClick={() => setShowDisableTunnelModal(true)}
                />
              </>
            ) : tunnelLoading ? (
              <>
                <StatusText>{tunnelProgress || "Creating tunnel..."}</StatusText>
                <IconButton
                  icon="power_settings_new"
                  label="Stop creating Tunnel"
                  tone="danger"
                  onClick={() => { setTunnelLoading(false); setTunnelProgress(""); }}
                />
              </>
            ) : tunnelStatus?.type === "error" ? (
              <Button size="sm" variant="secondary" aria-label="Enable Tunnel" onClick={requestEnableTunnel}>Enable</Button>
            ) : tunnelChecking ? (
              <>
                <StatusText>Checking...</StatusText>
                <IconButton
                  icon="power_settings_new"
                  label="Stop checking Tunnel"
                  tone="danger"
                  onClick={() => setTunnelChecking(false)}
                />
              </>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                aria-label="Enable Tunnel"
                onClick={requestEnableTunnel}
              >
                Enable
              </Button>
            )}
          </SettingTile>
          {/* Tailscale */}
          <SettingTile title="Tailscale Funnel" description="Route traffic through your Tailnet HTTPS endpoint.">
            {tsEnabled && !tsLoading ? (
              <>
                {!tsReachable && (
                  <StatusText tone="warning">
                    {tsEverReachable ? "Tailscale reconnecting..." : "Tailscale checking..."}
                  </StatusText>
                )}
                <IconButton
                  icon="power_settings_new"
                  label="Disable Tailscale"
                  tone="danger"
                  onClick={() => setShowDisableTsModal(true)}
                />
              </>
            ) : (tsLoading || tsConnecting) ? (
              <>
                <StatusText>{tsProgress || "Connecting..."}</StatusText>
                {tsAuthUrl && (
                  <Button
                    icon="open_in_new"
                    onClick={() => window.open(tsAuthUrl, "tailscale_auth", "width=600,height=700,noopener,noreferrer")}
                  >
                    {tsAuthLabel || "Open"}
                  </Button>
                )}
                <IconButton
                  icon="power_settings_new"
                  label="Stop connecting Tailscale"
                  tone="danger"
                  onClick={() => { tsRunRef.current += 1; setTsLoading(false); setTsConnecting(false); setTsProgress(""); clearUserAuth(); }}
                />
              </>
            ) : tsStatus?.type === "error" ? (
              <Button size="sm" variant="secondary" aria-label="Enable Tailscale Funnel" onClick={requestEnableTailscale}>Enable</Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                aria-label="Enable Tailscale Funnel"
                onClick={requestEnableTailscale}
              >
                Enable
              </Button>
            )}
          </SettingTile>
          <SettingTile id="require-api-key" title="Require API key" description="Requests without a valid key will be rejected.">
            <Toggle label={<span className="sr-only">Require API key</span>} className="gap-0" checked={requireApiKey} onChange={() => handleRequireApiKey(!requireApiKey)} />
          </SettingTile>
          <SettingTile
            title="Allow dashboard access via tunnel"
            description={tunnelEnabled || tsEnabled ? "Permit remote dashboard access. Login is still required." : "Available when Tunnel or Tailscale is enabled."}
            hint={<Tooltip text="When enabled, the dashboard can be accessed through your tunnel or Tailscale URL (login still required). When disabled, dashboard access via tunnel/Tailscale is completely blocked." />}
          >
            <Toggle
              label={<span className="sr-only">Allow dashboard access via tunnel</span>}
              className="gap-0"
              checked={tunnelDashboardAccess}
              disabled={!tunnelEnabled && !tsEnabled}
              onChange={() => handleTunnelDashboardAccess(!tunnelDashboardAccess)}
            />
          </SettingTile>
        </div>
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

      <QuickStartCard url={selectedEndpoint.url} keys={keys} maskKey={maskKey} copied={copied} onCopy={copy} />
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

      {/* Enable Tunnel Modal */}
      <Modal
        isOpen={showEnableTunnelModal}
        title="Enable Tunnel"
        onClose={() => setShowEnableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">
            Expose your local Momana to the internet. No port forwarding, no static IP needed. Share endpoint URL with your team or use it in Cursor, Cline, and other AI tools from anywhere.
          </p>

          <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {TUNNEL_BENEFITS.map((benefit) => (
              <li key={benefit.title} className="flex items-start gap-2.5">
                <span aria-hidden="true" className="material-symbols-outlined mt-0.5 shrink-0 text-[16px] text-text-muted">{benefit.icon}</span>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-text-main">{benefit.title}</p>
                  <p className="text-xs text-text-muted">{benefit.desc}</p>
                </div>
              </li>
            ))}
          </ul>

          <p className="text-xs text-text-muted">
            Requires outbound port 7844 (TCP/UDP). Connection may take 10-30s.
          </p>

          <div className="flex gap-2">
            <Button onClick={handleEnableTunnel} fullWidth>
              Start Tunnel
            </Button>
            <Button onClick={() => setShowEnableTunnelModal(false)} variant="ghost" fullWidth>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Disable Cloudflare Tunnel Modal */}
      <Modal
        isOpen={showDisableTunnelModal}
        title="Disable Tunnel"
        onClose={() => !tunnelLoading && setShowDisableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">The Cloudflare tunnel will be disconnected. Remote access via tunnel URL will stop working.</p>
          <div className="flex gap-2">
            <Button onClick={handleDisableTunnel} fullWidth disabled={tunnelLoading} variant="danger">
              {tunnelLoading ? "Disabling..." : "Disable"}
            </Button>
            <Button onClick={() => setShowDisableTunnelModal(false)} variant="ghost" fullWidth disabled={tunnelLoading}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Tailscale Modal */}
      <Modal
        isOpen={showTsModal}
        title="Tailscale Funnel"
        onClose={() => { if (!tsInstalling) { setShowTsModal(false); setTsSudoPassword(""); setTsStatus(null); } }}
      >
        <div className="flex flex-col gap-4">
          {/* Checking state */}
          {tsInstalled === null && (
            <p className="text-sm text-text-muted flex items-center gap-2">
              <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
              Checking...
            </p>
          )}

          {/* Not installed */}
          {tsInstalled === false && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">Tailscale is not installed. Install it to enable Funnel.</p>
              <div className="flex gap-2">
                <Button onClick={handleInstallTailscale} fullWidth>
                  Install Tailscale
                </Button>
                <Button onClick={() => setShowTsModal(false)} variant="ghost" fullWidth>Cancel</Button>
              </div>
            </div>
          )}

          {/* Installing with progress log */}
          {tsInstalling && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
                Installing Tailscale...
              </div>
              {tsInstallLog.length > 0 && (
                <div ref={tsLogRef} className="bg-surface-2 rounded-md p-2 max-h-40 overflow-auto font-mono text-xs text-text-muted">
                  {tsInstallLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Installed: show Connect button */}
          {tsInstalled === true && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm text-success">
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                Tailscale installed
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleConnectTailscale()}
                  fullWidth
                >
                  Connect
                </Button>
                <Button onClick={() => setShowTsModal(false)} variant="ghost" fullWidth>Cancel</Button>
              </div>
            </div>
          )}

          {tsStatus && <StatusAlert status={tsStatus} />}
        </div>
      </Modal>

      {/* Disable Tailscale Modal */}
      <Modal
        isOpen={showDisableTsModal}
        title="Disable Tailscale"
        onClose={() => !tsLoading && setShowDisableTsModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">Tailscale Funnel will be stopped. Remote access via Tailscale URL will stop working.</p>
          <div className="flex gap-2">
            <Button onClick={handleDisableTailscale} fullWidth disabled={tsLoading} variant="danger">
              {tsLoading ? "Disabling..." : "Disable"}
            </Button>
            <Button onClick={() => setShowDisableTsModal(false)} variant="ghost" fullWidth disabled={tsLoading}>Cancel</Button>
          </div>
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

/** Inline status line: 16px icon + 13px text, colour only from tone, no fill. */
function StatusText({ tone = "muted", icon = "progress_activity", children }) {
  const toneCls = tone === "warning" ? "text-warning" : tone === "danger" ? "text-danger" : "text-text-muted";
  return (
    <span role="status" className={`flex min-w-0 items-center gap-2 text-[13px] ${toneCls}`}>
      <span
        aria-hidden="true"
        className={`material-symbols-outlined shrink-0 text-[16px] ${icon === "progress_activity" ? "animate-spin" : ""}`}
      >
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

StatusText.propTypes = {
  tone: PropTypes.oneOf(["muted", "warning", "danger"]),
  icon: PropTypes.string,
  children: PropTypes.node,
};

function SettingTile({ id, title, description, hint, children }) {
  return (
    <div id={id} className="relative flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg bg-surface-2 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium text-text-main">{title}</p>
          {hint}
        </div>
        {description && <p className="max-w-prose mt-0.5 text-[13px] text-text-muted">{description}</p>}
      </div>
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 has-[[role=status]]:basis-full">{children}</div>
    </div>
  );
}

SettingTile.propTypes = {
  id: PropTypes.string,
  title: PropTypes.string.isRequired,
  description: PropTypes.string,
  hint: PropTypes.node,
  children: PropTypes.node,
};
