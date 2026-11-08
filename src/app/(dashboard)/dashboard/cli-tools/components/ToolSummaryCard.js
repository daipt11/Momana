"use client";

import Link from "next/link";
import Image from "next/image";
import { Badge, Card } from "@/shared/components";

// Derive simple connected/configured/not-installed status from API payload
function getStatus(status, tool) {
  if (tool?.configType === "guide") return { label: "Guide", variant: "neutral" };
  if (!status) return { label: "Unknown", variant: "neutral" };
  if (!status.installed) return { label: "Not installed", variant: "neutral" };
  if (status.has9Router) return { label: "Connected", variant: "success" };
  return { label: "Not configured", variant: "warning" };
}

export default function ToolSummaryCard({ toolId, tool, status, onRemove, disabled }) {
  const s = getStatus(status, tool);
  return (
    <div className="relative">
      <Card padding="sm" className="p-4 hover:bg-surface-2/70 transition-colors cursor-pointer">
        <Link href={`/dashboard/cli-tools/${toolId}`} className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <div className="size-8 flex items-center justify-center shrink-0 rounded-md border border-border-subtle bg-surface-2 p-1">
              {tool.image ? (
                <Image src={tool.image} alt={tool.name} width={24} height={24} className="size-6 object-contain" sizes="24px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
              ) : tool.icon ? (
                <span className="material-symbols-outlined text-[18px] text-text-muted">{tool.icon}</span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1 pr-8">
              <h3 className="font-semibold text-sm text-text-main truncate">{tool.name}</h3>
              {tool.description && (
                <p className="mt-0.5 truncate text-xs text-text-muted">
                  {tool.description.replace(" — ", " · ")}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-border-subtle pt-2.5">
            <Badge variant={s.variant} size="md" dot>{s.label}</Badge>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-text-main">
              Configure
              <span className="material-symbols-outlined text-[16px] text-text-muted">arrow_forward</span>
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
          className="absolute right-3 top-3 inline-flex size-7 items-center justify-center rounded-[6px] text-text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[16px]">delete</span>
        </button>
      </Card>
    </div>
  );
}
