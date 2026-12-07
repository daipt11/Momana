"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button, Modal } from "@/shared/components";
import { parseRedeemKeys } from "@/shared/constants/nghimmo";

const formatNumber = (n) => (typeof n === "number" ? n.toLocaleString() : n);

export default function TopupModal({ isOpen, connection, onClose, onDone }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { applied, failed, results, after } | { error }
  const keys = parseRedeemKeys(text);

  const handleSubmit = async () => {
    if (!connection || !keys.length) return;
    setSaving(true);
    setResult(null);
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(connection.id)}/topup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ redeemKeys: keys }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setResult({ error: data?.error || "Failed to top up" });
        return;
      }
      setResult(data);
      if (data.applied > 0) {
        // Results are in input order, so keep only the keys that failed for a retry.
        setText(keys.filter((_, i) => !data.results[i]?.ok).join("\n"));
        if (onDone) onDone();
      }
    } catch {
      setResult({ error: "Cannot reach server" });
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setText("");
    setResult(null);
    onClose();
  };

  if (!connection) return null;

  return (
    <Modal isOpen={isOpen} title={`Top up ${connection.name || "connection"}`} onClose={handleClose}>
      <div className="flex flex-col gap-4">
        <p className="text-xs text-text-muted">
          Paste redeem keys (<code>sk-...</code>), one per line. Each key&apos;s quota is stacked onto this connection&apos;s key at api.nghimmo.com/redeem. Redeemed keys are locked afterwards; keys that fail are skipped.
        </p>
        <textarea
          className="w-full rounded-md border border-border bg-surface-2 p-2 text-sm font-mono resize-y min-h-[140px] focus:outline-none focus:border-brand-500"
          placeholder={"sk-xxxxxxxxxxxxxxxx\nsk-yyyyyyyyyyyyyyyy"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {result?.error && <p className="text-xs text-danger break-words">{result.error}</p>}
        {result?.results && (
          <div className="flex flex-col gap-1 text-xs">
            <span className={`font-medium ${result.failed > 0 ? "text-warning" : "text-success"}`}>
              {result.applied} applied{result.failed > 0 ? `, ${result.failed} skipped` : ""}
            </span>
            {result.results.map((r, i) => (
              <span key={`${r.key}-${i}`} className={r.ok ? "text-text-muted" : "text-danger"}>
                <code>{r.key}</code>: {r.ok ? "OK" : r.error}
              </span>
            ))}
            {result.after && (
              <span className="text-text-muted">
                Now: {formatNumber(result.after.tokens_remaining)} / {formatNumber(result.after.tokens_total)} tokens remaining
              </span>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <Button onClick={handleSubmit} fullWidth disabled={saving || keys.length === 0}>
            {saving ? "Topping up..." : `Top up with ${keys.length || ""} key${keys.length === 1 ? "" : "s"}`}
          </Button>
          <Button onClick={handleClose} variant="ghost" fullWidth>Close</Button>
        </div>
      </div>
    </Modal>
  );
}

TopupModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
  }),
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func,
};
