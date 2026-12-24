"use client";

import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Card, Button, Badge, Input, PageHeader } from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";

const LOG_LEVEL_COLORS = {
  INFO: "text-primary-ink",
  WARN: "text-warning",
  ERROR: "text-danger-ink",
  DEBUG: "text-info",
};

const LEVELS = ["All", "Info", "Warn", "Error", "Debug"];
const LOGGER_SYMBOLS = {
  "\u2139": "INFO",
  "\u26a0": "WARN",
  "\u274c": "ERROR",
  "\u{1f50d}": "DEBUG",
};
const MINUTE = 60_000;
const BOTTOM_SLACK = 32;
let lineId = 0;

const isNearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_SLACK;

function parseLine(raw, receivedAt) {
  const time = raw.match(/^(\[\d{2}:\d{2}:\d{2}(?:\.\d+)?\]|\d{2}:\d{2}:\d{2}(?:\.\d+)?|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))(?=\s|$)\s*/);
  let message = raw.slice(time?.[0].length ?? 0);
  const levelPrefix = message.match(/^(?:\[(INFO|WARN|ERROR|DEBUG)\]|(INFO|WARN|ERROR|DEBUG))(?=\s|$)\s*/);
  // The gateway logger emits these exact symbols between a timestamp and a component tag.
  const symbol = time && !levelPrefix && message.match(/^(\u2139|\u26a0|\u274c|\u{1f50d})\uFE0F?\s+(?=\[)/u);
  const level = levelPrefix ? levelPrefix[1] || levelPrefix[2] : symbol ? LOGGER_SYMBOLS[symbol[1]] : null;
  if (level) message = message.slice((levelPrefix || symbol)[0].length);

  const tag = message.match(/^\[([a-z\d_.:-]+(?: [a-z\d_.:-]+)*)\](?=\s|$)\s*/i);
  if (tag) message = message.slice(tag[0].length);

  const timestamp = time?.[1];
  // An initial snapshot's clock-only timestamps don't tell us the date or time zone.
  const eventTime = timestamp?.includes("T") ? Date.parse(timestamp) : receivedAt;
  return { id: ++lineId, raw, message, timestamp, level, component: tag?.[1], eventTime };
}

function StreamSummary({ logs, now }) {
  const minuteCounts = Array(10).fill(0);
  const errors = [];
  const components = new Map();
  for (const log of logs) {
    if (log.component) {
      const name = log.component.toLowerCase();
      components.set(name, (components.get(name) || 0) + 1);
    }
    if (!Number.isFinite(log.eventTime)) continue;
    const age = now - log.eventTime;
    if (age < 0 || age >= 10 * MINUTE) continue;
    minuteCounts[9 - Math.floor(age / MINUTE)]++;
    if (log.level === "ERROR") errors.push(log);
  }
  const peak = Math.max(...minuteCounts);
  const points = minuteCounts.map((count, index) => `${2 + index * 24},${32 - (peak ? (count / peak) * 29 : 0)}`).join(" ");
  const topComponents = [...components].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <aside aria-label="Stream statistics" className="flex min-w-0 flex-col gap-4">
      <Card padding="sm">
        <h2 className="text-xs font-medium uppercase tracking-wide text-text-muted">Lines (last minute)</h2>
        <p className="mt-2 flex items-baseline gap-1">
          <span className="font-heading text-3xl font-semibold tabular-nums">{minuteCounts[9]}</span>
          <span className="text-xs text-text-muted">lines</span>
        </p>
        {peak > 0 && (
          <svg aria-hidden="true" viewBox="0 0 220 36" preserveAspectRatio="none" className="mt-3 h-9 w-full text-primary-ink">
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        <p className="mt-2 text-xs text-text-muted">From retained lines with known times</p>
      </Card>
      <Card padding="sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-text-muted">Errors (last 10 min)</h2>
          <span className={`font-heading text-2xl tabular-nums ${errors.length ? "text-danger-ink" : "text-text-muted"}`}>{errors.length}</span>
        </div>
        {errors.length > 0 && (
          <ul className="mt-3 space-y-2">
            {errors.slice(-3).reverse().map((error, index) => (
              <li key={index} className="rounded-md bg-surface-2 p-2 font-mono text-xs">
                {error.component && <p className="break-words text-danger-ink">[{error.component}]</p>}
                <p className="line-clamp-2 break-words text-text-muted">{error.message || "Error"}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card padding="sm">
        <h2 className="text-xs font-medium uppercase tracking-wide text-text-muted">Top components</h2>
        {topComponents.length ? (
          <ul className="mt-3 space-y-3 font-mono text-xs tabular-nums">
            {topComponents.map(([name, count]) => (
              <li key={name}>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0 break-words">[{name}]</span>
                  <span className="text-text-muted">{count}</span>
                </div>
                <div aria-hidden="true" className="mt-1 h-1.5 rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(count / topComponents[0][1]) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-xs text-text-muted">No component tags in retained lines.</p>}
      </Card>
    </aside>
  );
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connection, setConnection] = useState("Connecting");
  const [atBottom, setAtBottom] = useState(true);
  const [pausedLogs, setPausedLogs] = useState(null);
  const [level, setLevel] = useState("All");
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(0);
  const logRef = useRef(null);
  const atBottomRef = useRef(true);
  const paused = pausedLogs !== null;
  const retainedLogs = pausedLogs ?? logs;
  const filteredLogs = useMemo(() => {
    const search = query.trim().toLowerCase();
    return retainedLogs.filter((entry) => (
      (level === "All" || entry.level === level.toUpperCase()) &&
      (!search || entry.raw.toLowerCase().includes(search))
    ));
  }, [retainedLogs, level, query]);

  const trackBottom = (value) => {
    atBottomRef.current = value;
    setAtBottom(value);
  };

  const jumpToLatest = () => {
    const el = logRef.current;
    el.scrollTop = el.scrollHeight;
    trackBottom(true);
    // The button unmounts, so hand its focus to the log.
    el.focus({ preventScroll: true });
  };

  const handleClear = async () => {
    try {
      await fetch("/api/translator/console-logs", { method: "DELETE" });
      // UI cleared via SSE "clear" event
    } catch (err) {
      console.error("Failed to clear console logs:", err);
    }
  };

  const clearView = () => {
    setLogs([]);
    setPausedLogs((snapshot) => snapshot === null ? null : []);
  };

  const togglePause = () => {
    // Freeze the visible snapshot; the live buffer keeps only the newest maxLines for resume.
    setPausedLogs(paused ? null : logs);
  };

  const downloadLogs = () => {
    const file = new Blob([`${retainedLogs.map((entry) => entry.raw).join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "gateway-stdout.log";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  useEffect(() => {
    const es = new EventSource("/api/translator/console-logs/stream");
    const clock = setInterval(() => setNow(Date.now()), 5000);

    es.onopen = () => setConnection("Connected");

    es.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      const receivedAt = Date.now();
      setNow(receivedAt);

      if (msg.type === "init") {
        setLogs(msg.logs.slice(-CONSOLE_LOG_CONFIG.maxLines).map((line) => parseLine(line, null)));
      } else if (msg.type === "line" || msg.type === "lines") {
        const entries = (msg.type === "line" ? [msg.line] : msg.lines).map((line) => parseLine(line, receivedAt));
        setLogs((prev) => [...prev, ...entries].slice(-CONSOLE_LOG_CONFIG.maxLines));
      } else if (msg.type === "clear") {
        clearView();
      }
    };

    es.onerror = () => setConnection(es.readyState === EventSource.CONNECTING ? "Reconnecting" : "Disconnected");

    return () => {
      es.close();
      clearInterval(clock);
    };
  }, []);

  // Declared before the follow effect so a new filter is followed in the same commit.
  useLayoutEffect(() => {
    atBottomRef.current = true;
  }, [level, query]);

  // Layout effect: a queued scroll event must never see new lines before we have scrolled to them.
  // shortcut: a scrolled-up reader is held in place by native scroll anchoring, so lines drift as old
  // ones are trimmed in browsers without it; measure and restore the offset if that matters.
  useLayoutEffect(() => {
    const el = logRef.current;
    // Near the bottom also covers a list that was cleared or replaced and no longer overflows.
    if (!atBottomRef.current && !isNearBottom(el)) return;
    el.scrollTop = el.scrollHeight;
    trackBottom(true);
  }, [filteredLogs]);

  return (
    <div className="min-w-0">
      <PageHeader
        title="Console Log"
        subtitle="Live server output from the gateway process"
        actions={(
          <>
            <span role="status">
              <Badge variant={connection === "Connected" ? (paused ? "warning" : "success") : connection === "Reconnecting" ? "warning" : "default"} dot className="h-8 px-3">
                {connection === "Connected" ? (paused ? "Paused" : "Streaming") : connection}
              </Badge>
            </span>
            <Button type="button" variant="secondary" icon={paused ? "play_arrow" : "pause"} aria-pressed={paused} onClick={togglePause}>
              {paused ? "Resume stream" : "Pause stream"}
            </Button>
            <Button type="button" variant="ghost" icon="delete_sweep" onClick={clearView} title="Clear this view only">Clear</Button>
            <Button type="button" variant="ghost" icon="download" disabled={!retainedLogs.length} onClick={downloadLogs} title="Download all lines held in this view">Download</Button>
          </>
        )}
      />
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div role="group" aria-label="Log level" className="flex flex-wrap gap-1">
          {LEVELS.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={level === option ? "primary" : "secondary"}
              aria-pressed={level === option}
              onClick={() => setLevel(option)}
              className="min-h-8 rounded-full"
            >
              {option}
            </Button>
          ))}
        </div>
        <Input type="search" aria-label="Filter logs" placeholder="Filter logs" icon="search" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full sm:w-72" inputClassName="h-9" />
      </div>

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(220px,3fr)]">
        <Card padding="none" className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 font-mono text-xs tabular-nums text-text-muted">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary-ink">terminal</span>
              <span>Gateway console</span>
            </div>
            <span>{filteredLogs.length}{filteredLogs.length !== retainedLogs.length ? ` of ${retainedLogs.length}` : ""} lines <span aria-hidden="true">&middot;</span> Max {CONSOLE_LOG_CONFIG.maxLines}</span>
          </div>
          <div className="relative">
            <div
              ref={logRef}
              role="region"
              aria-label="Gateway console output"
              tabIndex={0}
              onScroll={(event) => trackBottom(isNearBottom(event.currentTarget))}
              className="h-[58dvh] min-h-64 overflow-auto bg-field px-4 py-3 font-mono text-[13px] leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-ink"
            >
              {!filteredLogs.length ? (
                <p className="font-sans text-text-muted">{retainedLogs.length ? "No logs match these filters." : "No console logs yet."}</p>
              ) : (
                <div className="space-y-1.5 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {filteredLogs.map((entry) => (
                    <div key={entry.id} className="rounded px-1 py-0.5 hover:bg-surface-2">
                      {entry.timestamp && <><span className="text-text-muted">{entry.timestamp}</span>{" "}</>}
                      {entry.level && <><span className={`inline-block min-w-[5ch] font-semibold ${LOG_LEVEL_COLORS[entry.level]}`}>{entry.level}</span>{" "}</>}
                      {entry.component && <><span className="text-primary-ink">[{entry.component}]</span>{" "}</>}
                      {entry.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {!atBottom && filteredLogs.length > 0 && (
              <Button type="button" size="sm" variant="secondary" icon="arrow_downward" onClick={jumpToLatest} className="absolute bottom-3 right-4">
                Jump to latest
              </Button>
            )}
          </div>
        </Card>
        <StreamSummary logs={retainedLogs} now={now} />
      </div>

      <details className="mt-4 text-xs text-text-muted">
        <summary className="w-fit cursor-pointer rounded-brand py-2 focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]">Server log controls</summary>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" variant="outline" onClick={handleClear}>Clear server log buffer</Button>
          <span>Clears the server buffer for every connected viewer.</span>
        </div>
      </details>
    </div>
  );
}
