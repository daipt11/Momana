"use client";

import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";

export default function ModelListRow({ modelId, fullModel, copied, onCopy, onRemove, onTest, testStatus, isTesting, name, caps, removeTitle = "Remove model" }) {
  const borderColor = testStatus === "ok"
    ? "border-green-500/40"
    : testStatus === "error"
    ? "border-red-500/40"
    : "border-border";

  const iconColor = testStatus === "ok"
    ? "#22c55e"
    : testStatus === "error"
    ? "#ef4444"
    : undefined;

  return (
    <div className={`flex min-w-0 items-center gap-3 p-3 rounded-lg border ${borderColor} hover:bg-sidebar/50`}>
      <span
        className="material-symbols-outlined shrink-0 text-base text-text-muted"
        style={iconColor ? { color: iconColor } : undefined}
      >
        {testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{modelId}</p>
        <div className="flex min-w-0 items-center gap-1 mt-1">
          <code className="min-w-0 text-xs text-text-muted font-mono bg-sidebar px-1.5 py-0.5 rounded break-all">{fullModel}</code>
        </div>
        {(name && name !== modelId || caps) && (
          <div className="flex flex-wrap items-center gap-1 mt-1 text-xs text-text-muted/70">
            {name && name !== modelId && <span className="min-w-0 truncate">{name}</span>}
            <CapacityBadges caps={caps} colorOverride="text-text-muted/70" size={12} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onTest && (
          <div className="relative group/btn">
            <button
              onClick={onTest}
              aria-label={`Test ${modelId}`}
              disabled={isTesting}
              className="p-0.5 hover:bg-sidebar rounded text-text-muted hover:text-primary transition-colors"
            >
              <span className="material-symbols-outlined text-sm" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
                {isTesting ? "progress_activity" : "science"}
              </span>
            </button>
            <span className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 text-[10px] text-text-muted whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity">
              {isTesting ? "Testing..." : "Test"}
            </span>
          </div>
        )}
        <div className="relative group/btn">
          <button
            onClick={() => onCopy(fullModel, `model-${modelId}`)}
            aria-label={`Copy ${modelId}`}
            className="p-0.5 hover:bg-sidebar rounded text-text-muted hover:text-primary"
          >
            <span className="material-symbols-outlined text-sm">
              {copied === `model-${modelId}` ? "check" : "content_copy"}
            </span>
          </button>
          <span className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 text-[10px] text-text-muted whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-opacity">
            {copied === `model-${modelId}` ? "Copied!" : "Copy"}
          </span>
        </div>
        <button
          onClick={onRemove}
          className="p-1 hover:bg-red-50 rounded text-red-500"
          title={removeTitle}
        >
          <span className="material-symbols-outlined text-sm">close</span>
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
  isTesting: PropTypes.bool,
  name: PropTypes.string,
  caps: PropTypes.object,
  removeTitle: PropTypes.string,
};
