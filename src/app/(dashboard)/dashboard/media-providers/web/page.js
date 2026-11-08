"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS, getProvidersByKind } from "@/shared/constants/providers";

function getEffectiveStatus(conn) {
  const isCooldown = Object.entries(conn).some(
    ([k, v]) => k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now()
  );
  return conn.testStatus === "unavailable" && !isCooldown ? "active" : conn.testStatus;
}

function ProviderCard({ provider, kind, connections }) {
  const providerInfo = AI_PROVIDERS[provider.id];
  const isNoAuth = !!providerInfo?.noAuth;
  const providerConns = connections.filter((c) => c.provider === provider.id);
  const connected = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "active" || s === "success"; }).length;
  const error = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "error" || s === "expired" || s === "unavailable"; }).length;
  const total = providerConns.length;
  const allDisabled = total > 0 && providerConns.every((c) => c.isActive === false);

  const renderStatus = () => {
    if (allDisabled) return <Badge className="text-xs" variant="default" size="md">Disabled</Badge>;
    if (isNoAuth) return <Badge className="text-xs" variant="success" size="md" dot>Connected</Badge>;
    if (total === 0) return <Badge className="text-xs" variant="default" size="md">Not tested</Badge>;
    return (
      <>
        {connected > 0 && <Badge className="text-xs" variant="success" size="md" dot>{connected > 1 ? `${connected} Connected` : "Connected"}</Badge>}
        {error > 0 && <Badge className="text-xs" variant="error" size="md" dot>{error > 1 ? `${error} Error` : "Error"}</Badge>}
        {connected === 0 && error === 0 && <Badge className="text-xs" variant="default" size="md">Not tested</Badge>}
      </>
    );
  };

  return (
    <Link href={`/dashboard/media-providers/${kind}/${provider.id}`} className="group block min-w-0">
      <div className={`px-4 py-3.5 hover:bg-surface-2 transition-colors cursor-pointer ${allDisabled ? "opacity-55" : ""}`}>
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="size-8 rounded-md flex items-center justify-center shrink-0">
              <ProviderIcon
                src={`/providers/${provider.id}.png`}
                alt={provider.name}
                size={28}
                className="object-contain rounded-md max-w-[28px] max-h-[28px]"
                fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
                fallbackColor={provider.color}
              />
            </div>
            <div className="min-w-0 flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="font-medium text-sm text-text-main truncate">{provider.name}</h3>
              <div className="flex items-center gap-1.5 flex-wrap">{renderStatus()}</div>
            </div>
          </div>
          <span className="text-xs text-text-muted tabular-nums text-right shrink-0">
            {total} account{total === 1 ? "" : "s"}
          </span>
        </div>
      </div>
    </Link>
  );
}

function ComboList({ combos }) {
  if (combos.length === 0) {
    return <p className="text-xs text-text-muted italic">No combos yet.</p>;
  }
  return (
    <div className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border bg-surface overflow-hidden">
      {combos.map((combo) => (
        <Link key={combo.id} href={`/dashboard/media-providers/combo/${combo.id}`}>
          <div className="px-4 py-3 hover:bg-surface-2 transition-colors cursor-pointer">
            <div className="flex min-w-0 items-center gap-3">
              <span className="material-symbols-outlined text-text-muted text-[18px]">layers</span>
              <code className="text-sm font-mono font-medium flex-1 truncate">{combo.name}</code>
              {/* Provider icons preview */}
              <div className="flex flex-wrap items-center gap-1 sm:shrink-0">
                {combo.models.slice(0, 6).map((entry, i) => {
                  const pid = typeof entry === "string" ? entry.split("/")[0] : "";
                  const p = AI_PROVIDERS[pid];
                  return (
                    <div key={`${entry}-${i}`} title={p?.name || entry} className="size-5 rounded-md flex items-center justify-center">
                      <ProviderIcon
                        src={`/providers/${pid}.png`}
                        alt={p?.name || pid}
                        size={18}
                        className="object-contain rounded-md max-w-[18px] max-h-[18px]"
                        fallbackText={p?.textIcon || pid.slice(0, 2).toUpperCase()}
                        fallbackColor={p?.color}
                      />
                    </div>
                  );
                })}
                {combo.models.length > 6 && (
                  <span className="text-xs text-text-muted ml-1 tabular-nums">+{combo.models.length - 6}</span>
                )}
              </div>
              <span className="text-xs text-text-muted shrink-0 tabular-nums">{combo.models.length}</span>
              <span className="material-symbols-outlined text-text-muted text-[16px]">chevron_right</span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function Section({ title, icon, kind, providers, connections, combos, onCreateCombo }) {
  return (
    <div className="flex flex-col gap-3">
      {/* Header — title left, Create Combo right */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-text-muted">{icon}</span>
          <h2 className="text-base font-semibold">{title}</h2>
          <span className="text-xs text-text-muted tabular-nums">({providers.length} providers · {combos.length} combos)</span>
        </div>
        <Button size="sm" icon="add" onClick={onCreateCombo}>Create Combo</Button>
      </div>

      {/* Combos — top */}
      {combos.length > 0 && (
        <div>
          <ComboList combos={combos} />
        </div>
      )}

      {/* Providers grid — bottom */}
      {providers.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-border rounded-lg text-text-muted text-sm">
          No providers.
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border bg-surface overflow-hidden">
          {providers.map((p) => (
            <ProviderCard key={p.id} provider={p} kind={kind} connections={connections} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function WebProvidersPage() {
  const router = useRouter();
  const [connections, setConnections] = useState([]);
  const [combos, setCombos] = useState([]);

  const fetchAll = async () => {
    try {
      const [connsRes, combosRes] = await Promise.all([
        fetch("/api/providers", { cache: "no-store" }),
        fetch("/api/combos", { cache: "no-store" }),
      ]);
      if (connsRes.ok) setConnections((await connsRes.json()).connections || []);
      if (combosRes.ok) setCombos((await combosRes.json()).combos || []);
    } catch { /* noop */ }
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchAll(); }, []);

  const searchProviders = getProvidersByKind("webSearch");
  const fetchProviders = getProvidersByKind("webFetch");
  const searchCombos = combos.filter((c) => c.kind === "webSearch");
  const fetchCombos = combos.filter((c) => c.kind === "webFetch");

  const handleCreateCombo = async (kind) => {
    // Generate unique default name
    const base = kind === "webSearch" ? "search-combo" : "fetch-combo";
    let name = base;
    let i = 1;
    const existing = new Set(combos.map((c) => c.name));
    while (existing.has(name)) { name = `${base}-${i++}`; }
    const res = await fetch("/api/combos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, models: [], kind }),
    });
    if (res.ok) {
      const created = await res.json();
      router.push(`/dashboard/media-providers/combo/${created.id}`);
    } else {
      const err = await res.json();
      alert(err.error || "Failed to create combo");
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <Section
        title="Web Search" icon="search" kind="webSearch"
        providers={searchProviders} connections={connections} combos={searchCombos}
        onCreateCombo={() => handleCreateCombo("webSearch")}
      />

      {/* Divider between sections */}
      <div className="border-t border-border" />

      <Section
        title="Web Fetch" icon="travel_explore" kind="webFetch"
        providers={fetchProviders} connections={connections} combos={fetchCombos}
        onCreateCombo={() => handleCreateCombo("webFetch")}
      />
    </div>
  );
}
