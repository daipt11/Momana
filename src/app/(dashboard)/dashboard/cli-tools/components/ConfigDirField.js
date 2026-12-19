"use client";

import { useState } from "react";
import { Button, Input } from "@/shared/components";
import { CLI_TOOL_DEFAULT_DIRS } from "@/shared/constants/cliTools";

// Lets the user point a CLI tool at a non-default config directory (settings.cliToolPaths).
export default function ConfigDirField({ toolId, paths, onSaved }) {
  const saved = paths[toolId] || "";
  const [value, setValue] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (next) => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliToolPaths: { ...paths, [toolId]: next } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
      setValue(data.cliToolPaths?.[toolId] || "");
      onSaved(data.cliToolPaths || {});
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(e) => { e.preventDefault(); save(value); }}
    >
      <Input
        label="Config directory"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={CLI_TOOL_DEFAULT_DIRS[toolId]}
        hint={`Leave empty to use ${CLI_TOOL_DEFAULT_DIRS[toolId]}`}
        error={error}
        className="min-w-0 flex-1"
      />
      <div className="flex gap-2 sm:mt-6">
        <Button type="submit" size="sm" disabled={saving || value.trim() === saved}>Save</Button>
        {saved && (
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => save("")}>Use default</Button>
        )}
      </div>
    </form>
  );
}
