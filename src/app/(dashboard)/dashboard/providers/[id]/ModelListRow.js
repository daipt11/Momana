"use client";

import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";

export default function ModelListRow({ modelId, fullModel, copied, onCopy, onRemove, onTest, testStatus, latencyMs, isTesting, name, caps, removeTitle = "Remove model" }) {
  const borderColor = testStatus === "ok"
    ? "border-border"
    : testStatus === "error"
    ? "border-border"
    : "border-border";

  const iconColor = testStatus === "ok"
    ? "var(--color-success)"
    : testStatus === "error"
    ? "var(--color-danger)"
    : undefined;

  return (
    <div className={`flex min-w-0 flex-wrap items-center gap-2 p-4 rounded-lg border ${borderColor} hover:bg-surface-2`}>
      <span
        className="material-symbols-outlined shrink-0 text-base text-text-muted"
        style={iconColor ? { color: iconColor } : undefined}
      >
        {testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-mono font-medium truncate">{modelId}</p>
        <div className="flex min-w-0 items-center gap-1.5 mt-1">
          <code className="min-w-0 text-xs text-text-muted font-mono bg-surface-2 px-1.5 py-0.5 rounded-md break-all">{fullModel}</code>
          <button
            type="button"
            onClick={() => onCopy(fullModel, `model-${modelId}`)}
            aria-label={`Copy ${fullModel}`}
            title={copied === `model-${modelId}` ? "Copied" : `Copy ${fullModel}`}
            className="inline-flex size-7 shrink-0 items-center justify-center hover:bg-surface-3 rounded-[6px] text-text-muted hover:text-text-main transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">
              {copied === `model-${modelId}` ? "check" : "content_copy"}
            </span>
          </button>
        </div>
        {(name && name !== modelId || caps) && (
          <div className="flex flex-wrap items-center gap-1 mt-1 text-xs text-text-muted/70">
            {name && name !== modelId && <span className="min-w-0 truncate">{name}</span>}
            <CapacityBadges caps={caps} colorOverride="text-text-muted/70" size={12} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onTest && latencyMs != null && !isTesting && (
          <span className={`text-xs tabular-nums ${testStatus === "error" ? "text-danger" : "text-text-muted"}`} title="Response time">{latencyMs}ms</span>
        )}
        {onTest && (
          <div className="relative group/btn">
            <button
              type="button"
              onClick={onTest}
              aria-label={`Test ${modelId}`}
              disabled={isTesting}
              className="inline-flex size-8 items-center justify-center hover:bg-surface-3 rounded-md text-text-muted hover:text-text-main transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
                {isTesting ? "progress_activity" : "science"}
              </span>
            </button>
            <span className="pointer-events-none absolute top-7 left-1/2 -translate-x-1/2 text-xs text-text-muted whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity">
              {isTesting ? "Testing..." : "Test"}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${removeTitle} ${modelId}`}
          className="inline-flex size-8 items-center justify-center hover:bg-surface-3 rounded-md text-text-muted hover:text-danger transition-colors"
          title={removeTitle}
        >
          <span className="material-symbols-outlined text-[16px]">close</span>
        </button>
      </div>
    </div>
  );
}

ModelListRow.propTypes = {
  modelId: PropTypes.string.isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  onTest: PropTypes.func,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  latencyMs: PropTypes.number,
  isTesting: PropTypes.bool,
  name: PropTypes.string,
  caps: PropTypes.object,
  removeTitle: PropTypes.string,
};
