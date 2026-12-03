"use client";

import { useState, useEffect, useRef } from "react";
import { Card, Button, Badge, PageHeader } from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const LOG_LEVEL_COLORS = {
  LOG: "text-text-main",
  INFO: "text-primary-ink",
  WARN: "text-warning",
  ERROR: "text-danger",
  DEBUG: "text-text-muted",
};

function colorLine(line) {
  const match = line.match(/\[(\w+)\]/g);
  const levelTag = match ? match[1]?.replace(/\[|\]/g, "") : null;
  const color = LOG_LEVEL_COLORS[levelTag] || "text-text-main";
  return <span className={color}>{line}</span>;
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const logRef = useRef(null);

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
      // UI cleared via SSE "clear" event
    } catch (err) {
      console.error("Failed to clear console logs:", err);
    }
  };

  useEffect(() => {
    const es = new EventSource("/api/translator/console-logs/stream");

    es.onopen = () => setConnected(true);

    es.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === "init") {
        setLogs(msg.logs.slice(-CONSOLE_LOG_CONFIG.maxLines));
      } else if (msg.type === "line") {
        setLogs((prev) => {
          const next = [...prev, msg.line];
          return next.length > CONSOLE_LOG_CONFIG.maxLines ? next.slice(-CONSOLE_LOG_CONFIG.maxLines) : next;
        });
      } else if (msg.type === "lines") {
        setLogs((prev) => {
          const next = [...prev, ...msg.lines];
          return next.length > CONSOLE_LOG_CONFIG.maxLines ? next.slice(-CONSOLE_LOG_CONFIG.maxLines) : next;
        });
      } else if (msg.type === "clear") {
        setLogs([]);
      }
    };

    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  // Auto-scroll to bottom on new logs
  useEffect(() => {
    if (!logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  return (
    <div className="min-w-0">
      <PageHeader
        title="Console Log"
        subtitle="Live server output from the gateway process"
        actions={(
          <>
            <Badge variant={connected ? "success" : "default"} dot size="md">
              {connected ? "Connected" : "Disconnected"}
            </Badge>
            <Button variant="secondary" icon="delete" onClick={handleClear}>
              Clear
            </Button>
          </>
        )}
      />
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2 font-mono text-xs text-text-muted tabular-nums">
            <span className="material-symbols-outlined text-[16px] text-text-muted">terminal</span>
            <span>{logs.length} lines</span>
            <span aria-hidden="true">·</span>
            <span>Max {CONSOLE_LOG_CONFIG.maxLines}</span>
          </div>
        </div>

        {/* taste-skill-ignore: literal server console log output requires monospace */}
        <div
          ref={logRef}
          className="h-[60dvh] min-h-64 overflow-auto bg-field p-4 font-mono text-xs leading-relaxed custom-scrollbar sm:p-6 sm:text-sm"
        >
          {logs.length === 0 ? (
            <span className="text-text-muted font-sans">No console logs yet.</span>
          ) : (
            <div className="space-y-1 whitespace-pre">
              {logs.map((line, i) => (
                <div key={i}>{colorLine(line)}</div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
