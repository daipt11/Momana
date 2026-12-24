"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Button, Card, Select } from "@/shared/components";
import { buildQuickStart } from "../quickStart";

export default function QuickStartCard({ url, keys, maskKey, copied, onCopy }) {
  const [keyId, setKeyId] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState([]);

  useEffect(() => {
    fetch("/api/combos")
      .then((res) => (res.ok ? res.json() : {}))
      // Media pages keep webSearch/webFetch combos in this list; only LLM ones answer chat.
      .then((data) => setModels((data.combos || []).filter((c) => !c.kind || c.kind === "llm").map((c) => c.name)))
      .catch(() => {});
  }, []);

  const activeKeys = keys.filter((k) => k.isActive !== false);
  const key = activeKeys.find((k) => k.id === keyId) || activeKeys[0];
  const selectedModel = model || models[0] || "";
  const shown = url && buildQuickStart({ url, apiKey: key && maskKey(key.key), model: selectedModel });

  return (
    <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 sm:p-6 lg:col-start-2 lg:row-start-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold text-text-main">Quick start</h2>
        <Button
          size="sm"
          variant="secondary"
          icon={copied === "quick_start" ? "check" : "content_copy"}
          disabled={!url}
          onClick={() => onCopy(buildQuickStart({ url, apiKey: key?.key, model: selectedModel }), "quick_start")}
        >
          {copied === "quick_start" ? "Copied" : "Copy"}
        </Button>
      </div>
      <Select
        label="API key"
        placeholder="No active API key"
        value={key?.id || ""}
        onChange={(e) => setKeyId(e.target.value)}
        options={activeKeys.map((k) => ({ value: k.id, label: k.name }))}
      />
      <Select
        label="Model"
        placeholder="No combos available"
        value={selectedModel}
        onChange={(e) => setModel(e.target.value)}
        options={models.map((name) => ({ value: name, label: name }))}
      />
      <div className="flex-1 rounded-lg bg-field p-4">
        {shown ? (
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-text-main [overflow-wrap:anywhere]"><code>{shown}</code></pre>
        ) : (
          <p className="text-sm text-text-muted">Select an available URL for a curl example.</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
        <span>OpenAI-compatible schema</span>
        <code className="text-primary-ink [overflow-wrap:anywhere]">POST /v1/chat/completions</code>
      </div>
    </Card>
  );
}

QuickStartCard.propTypes = {
  url: PropTypes.string.isRequired,
  keys: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    key: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
  maskKey: PropTypes.func.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
};
