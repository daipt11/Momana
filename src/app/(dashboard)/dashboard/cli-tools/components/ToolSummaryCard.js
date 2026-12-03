"use client";

import Link from "next/link";
import Image from "next/image";
import { Badge, Card } from "@/shared/components";
import { parseCodexProfileModel } from "./codexConfig";

// Derive simple connected/configured/not-installed status from API payload
function getStatus(status, tool) {
  if (tool?.configType === "guide") return { label: "Guide", variant: "neutral" };
  if (!status) return { label: "Unknown", variant: "neutral" };
  if (!status.installed) return { label: "Not detected", variant: "neutral" };
  if (status.hasMomana) return { label: "Connected", variant: "success" };
  return { label: "Not configured", variant: "warning" };
}

export default function ToolSummaryCard({ toolId, tool, status, onRemove, disabled }) {
  const s = getStatus(status, tool);
  const model = {
    claude: status?.settings?.model || status?.settings?.env?.ANTHROPIC_MODEL,
    codex: toolId === "codex" ? parseCodexProfileModel(status?.config) : undefined,
    opencode: status?.opencode?.activeModel,
    openclaw: status?.settings?.agents?.defaults?.model?.primary,
    hermes: status?.settings?.model?.default,
    "grok-build": status?.settings?.model?.model,
  }[toolId];

  return (
    <Card padding="none" className="relative min-w-0">
      <Link href={`/dashboard/cli-tools/${toolId}`} className="group flex h-full flex-col gap-4 rounded-xl p-4 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary">
        <div className="flex items-start gap-3">
          <div className="size-10 flex items-center justify-center shrink-0 rounded-lg border border-border-subtle bg-surface-2">
            {tool.image ? (
              <Image src={tool.image} alt={tool.name} width={24} height={24} className="size-6 object-contain" sizes="24px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
            ) : tool.icon ? (
              <span className="material-symbols-outlined text-[18px] text-text-muted">{tool.icon}</span>
            ) : null}
          </div>
          <div className="min-w-0 flex-1 pr-8">
            <h3 className="break-words font-heading text-base font-semibold text-text-main">{tool.name}</h3>
            {tool.description && (
              <p className="mt-1 text-xs leading-relaxed text-text-muted">
                {tool.description.replace(" — ", " · ")}
              </p>
            )}
          </div>
        </div>
        {typeof model === "string" && model && (
          <code className="block min-w-0 overflow-x-auto whitespace-nowrap rounded-md border border-border-subtle bg-bg px-3 py-2 font-mono text-xs text-text-main">
            {model}
          </code>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
          <Badge variant={s.variant} dot>{s.label}</Badge>
          <span className="inline-flex min-h-8 items-center gap-2 rounded-md bg-primary px-3 text-xs font-medium text-on-primary group-hover:bg-primary-hover">
            Configure
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </span>
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Remove ${tool.name}`}
        title="Remove configuration"
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onRemove();
        }}
        className="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
      >
        <span className="material-symbols-outlined text-[16px]">delete</span>
      </button>
    </Card>
  );
}
