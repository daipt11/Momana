"use client";

import Link from "next/link";
import Image from "next/image";
import { Badge, Button, Card } from "@/shared/components";
import { parseCodexProfileModel } from "./codexConfig";

// Derive simple connected/configured/not-installed status from API payload
function getStatus(status, tool) {
  if (tool?.configType === "guide") return { label: "Guide", variant: "neutral" };
  if (!status || status.error) return { label: "Unknown", variant: "neutral" };
  if (!status.installed) return { label: "Not detected locally", variant: "neutral" };
  if (status.hasMomana) return { label: "Connected", variant: "success" };
  return { label: "Not configured", variant: "warning" };
}

export default function ToolSummaryCard({ toolId, tool, status, onAdd, onRemove, onGuide, disabled }) {
  const s = getStatus(status, tool);
  const piModels = toolId === "pi" ? status?.config?.providers?.momana?.models : undefined;
  const model = {
    claude: status?.settings?.model || status?.settings?.env?.ANTHROPIC_MODEL,
    codex: toolId === "codex" ? parseCodexProfileModel(status?.config) : undefined,
    opencode: status?.opencode?.activeModel,
    openclaw: status?.settings?.agents?.defaults?.model?.primary,
    hermes: status?.settings?.model?.default,
    "grok-build": status?.settings?.model?.model,
    cowork: status?.cowork?.models?.length === 1 ? status.cowork.models[0] : undefined,
    pi: piModels?.length === 1 ? piModels[0]?.id : undefined,
  }[toolId];

  return (
    <Card padding="none" className={`flex min-w-0 flex-col gap-4 p-4 sm:p-5 ${onRemove ? "border-t-2 border-t-primary" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-2">
          {tool.image ? (
            <Image src={tool.image} alt="" width={24} height={24} className="size-6 object-contain" sizes="24px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
          ) : (
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-muted">{tool.icon || "terminal"}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-heading text-lg font-semibold text-text-main">{tool.name}</h2>
          <Badge variant={s.variant} dot className="mt-1">{s.label}</Badge>
        </div>
        {onRemove && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            icon="delete"
            aria-label={`Remove ${tool.name}`}
            title="Remove configuration"
            disabled={disabled}
            onClick={onRemove}
          />
        )}
      </div>
      {tool.description && <p className="text-xs text-text-muted">{tool.description}</p>}
      {typeof model === "string" && model && (
        <code title={model} className="block min-w-0 truncate rounded-md bg-field px-3 py-2 font-mono text-xs text-primary-ink">{model}</code>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {onAdd ? (
          <Button className="flex-1" disabled={disabled} onClick={onAdd} aria-label={`Configure ${tool.name} before applying`} title="Open configuration before applying">Apply</Button>
        ) : (
          <Link
            href={`/dashboard/cli-tools/${toolId}`}
            aria-label={`Configure ${tool.name} before applying`}
            title="Open configuration before applying"
            className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
          >
            Apply
          </Link>
        )}
        {onGuide && <Button variant="secondary" onClick={onGuide}>Installation Guide</Button>}
      </div>
    </Card>
  );
}
