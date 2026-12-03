"use client";

import { useState } from "react";
import { Card, Button, Badge, PageHeader } from "@/shared/components";
import { useTheme } from "@/shared/hooks/useTheme";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import dynamic from "next/dynamic";
import { MONACO_VS_PATH } from "@/shared/constants/monaco";

const Editor = dynamic(
  () => import("@monaco-editor/react").then((mod) => {
    mod.loader.config({ paths: { vs: MONACO_VS_PATH } });
    return mod.default;
  }),
  { ssr: false }
);

// 7 steps matching requestLogger files exactly
const STEPS = [
  { id: 1, label: "Client Request",         file: "1_req_client.json",  lang: "json", desc: "Raw request from client" },
  { id: 2, label: "Source Body",            file: "2_req_source.json",  lang: "json", desc: "After initial conversion" },
  { id: 3, label: "OpenAI Intermediate",    file: "3_req_openai.json",  lang: "json", desc: "source → openai" },
  { id: 4, label: "Target Request",         file: "4_req_target.json",  lang: "json", desc: "openai → target + URL + headers" },
  { id: 5, label: "Provider Response",      file: "5_res_provider.txt", lang: "text", desc: "Raw SSE from provider" },
  { id: 6, label: "OpenAI Response",        file: "6_res_openai.txt",   lang: "text", desc: "target → openai (response)" },
  { id: 7, label: "Client Response",        file: "7_res_client.txt",   lang: "text", desc: "Final response to client" },
];

const EDITOR_OPTIONS = {
  minimap: { enabled: false },
  fontSize: 13,
  fontFamily: "var(--font-mono)",
  lineNumbers: "on",
  scrollBeyondLastLine: false,
  wordWrap: "off",
  automaticLayout: true,
};

function MetaBadge({ label, value, variant = "default" }) {
  const isMono = label === "provider" || label === "model";
  return (
    <Badge variant={variant} size="md" className="h-auto! min-h-6 max-w-full py-1 text-xs">
      <span className="text-text-muted font-sans text-xs">{label}:</span>
      {isMono ? <code className="min-w-0 break-all font-mono">{value}</code> : <span>{value}</span>}
    </Badge>
  );
}

export default function TranslatorPage() {
  const { isDark } = useTheme();
  const [contents, setContents] = useState({});
  const [expanded, setExpanded] = useState({ 1: true });
  const [loading, setLoading] = useState({});
  // Detected from step 1: { provider, model, sourceFormat, targetFormat }
  const [meta, setMeta] = useState(null);

  const setLoad = (key, val) => setLoading(prev => ({ ...prev, [key]: val }));
  const setContent = (id, val) => setContents(prev => ({ ...prev, [id]: val }));
  const toggle = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const openNext = (nextId) => setExpanded(prev => {
    const next = {};
    STEPS.forEach(s => { next[s.id] = false; });
    next[nextId] = true;
    return next;
  });

  // Load file from logs/translator/
  const handleLoad = async (stepId) => {
    const step = STEPS.find(s => s.id === stepId);
    setLoad(`load-${stepId}`, true);
    try {
      const res = await fetch(`/api/translator/load?file=${step.file}`);
      const data = await res.json();
      if (data.success) {
        setContent(stepId, data.content);
        if (stepId === 1) await detectMeta(data.content);
      } else {
        alert(data.error || "File not found");
      }
    } catch (e) {
      alert(e.message);
    }
    setLoad(`load-${stepId}`, false);
  };

  // Step 1: detect provider/format from model field
  const detectMeta = async (rawContent) => {
    try {
      const body = typeof rawContent === "string" ? JSON.parse(rawContent) : rawContent;
      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 1, body })
      });
      const data = await res.json();
      if (data.success) setMeta(data.result);
    } catch { /* ignore */ }
  };

  const save = (file, content) => fetch("/api/translator/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, content })
  }).catch(() => {});

  // Step 1 → Step 3: source → OpenAI intermediate
  const handleToOpenAI = async () => {
    setLoad("toOpenAI", true);
    try {
      const raw = contents[1];
      const body = JSON.parse(raw);
      // Save input: 1_req_client.json + 2_req_source.json (body only)
      save("1_req_client.json", raw);
      save("2_req_source.json", JSON.stringify({ timestamp: new Date().toISOString(), headers: {}, body: body.body || body }, null, 2));

      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 2, body })
      });
      const data = await res.json();
      if (!data.success) { alert(data.error); return; }
      const str = JSON.stringify(data.result.body, null, 2);
      setContent(3, str);
      openNext(3);
    } catch (e) { alert(e.message); }
    setLoad("toOpenAI", false);
  };

  // Step 3 → Step 4: OpenAI → target + build URL/headers
  const handleToTarget = async () => {
    setLoad("toTarget", true);
    try {
      const raw = contents[3];
      const openaiBody = JSON.parse(raw);
      // Save input: 3_req_openai.json
      save("3_req_openai.json", raw);

      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 3, body: { ...openaiBody, provider: meta?.provider, model: meta?.model } })
      });
      const data = await res.json();
      if (!data.success) { alert(data.error); return; }
      // Embed provider + model so Send works even without meta
      const step4Content = { ...data.result, provider: meta?.provider, model: meta?.model };
      setContent(4, JSON.stringify(step4Content, null, 2));
      openNext(4);
    } catch (e) { alert(e.message); }
    setLoad("toTarget", false);
  };

  // Step 4 → Step 5: send to provider via executor
  const handleSend = async () => {
    setLoad("send", true);
    try {
      const raw = contents[4];
      const step4 = JSON.parse(raw);
      // Save input: 4_req_target.json
      save("4_req_target.json", raw);

      // Read provider/model from step4 content (embedded during build), fallback to meta
      const provider = step4.provider || meta?.provider;
      const model = step4.model || meta?.model;

      if (!provider || !model) {
        alert("Missing provider or model. Please run step 1 first to detect them.");
        return;
      }

      const res = await fetch("/api/translator/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, body: step4.body || step4 })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        alert(err.error || "Send failed");
        return;
      }

      // Accumulate streaming response
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
      }

      setContent(5, full);
      openNext(5);

      // Save to logs/translator/5_res_provider.txt
      await fetch("/api/translator/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: "5_res_provider.txt", content: full })
      });
    } catch (e) {
      alert(e.message);
    } finally {
      setLoad("send", false);
    }
  };

  const { copied, copy } = useCopyToClipboard();

  const handleCopy = async (id) => {
    if (!contents[id]) return;
    copy(contents[id], `translator-step-${id}`);
  };

  const handleFormat = (id) => {
    try {
      const obj = JSON.parse(contents[id]);
      setContent(id, JSON.stringify(obj, null, 2));
    } catch { /* not JSON, skip */ }
  };

  // Render action button per step
  const getAction = (stepId) => {
    if (stepId === 1) return <Button size="sm" variant="primary" iconRight="arrow_forward" loading={loading["toOpenAI"]} onClick={handleToOpenAI}>To OpenAI</Button>;
    if (stepId === 3) return <Button size="sm" variant="primary" iconRight="arrow_forward" loading={loading["toTarget"]} onClick={handleToTarget}>To Target</Button>;
    if (stepId === 4) return <Button size="sm" variant="primary" icon="send" loading={loading["send"]} onClick={handleSend}>Send</Button>;
    return null;
  };

  return (
    <div className="min-w-0">
      <PageHeader
        title="Translator"
        subtitle="Inspect, edit, and replay each payload transformation stage between the client and provider."
      />
      {meta && (
        <Card padding="none" className="mb-6 p-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
            <MetaBadge label="src" value={meta.sourceFormat} variant="info" />
            <span className="material-symbols-outlined text-text-muted text-[16px]">arrow_forward</span>
            <MetaBadge label="dst" value={meta.targetFormat} variant="warning" />
            <MetaBadge label="provider" value={meta.provider} variant="success" />
            <MetaBadge label="model" value={meta.model} variant="neutral" />
          </div>
        </Card>
      )}

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {STEPS.map((step) => {
          const action = getAction(step.id);
          const isExpanded = !!expanded[step.id];
          const content = contents[step.id] || "";

          return (
            <Card key={step.id} padding="none" className="min-w-0 overflow-hidden">
              <div className="divide-y divide-border">
                {/* Step header */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-2 p-4">
                  <button
                    type="button"
                    onClick={() => toggle(step.id)}
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left group cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px] text-text-muted group-hover:text-text-main transition-colors">
                      {isExpanded ? "expand_more" : "chevron_right"}
                    </span>
                    <span className="text-xs text-text-muted w-4 tabular-nums">{step.id}.</span>
                    <h3 className="font-heading text-sm font-semibold text-text-main">{step.label}</h3>
                    <code className="break-all font-mono text-xs text-text-muted">{step.file}</code>
                    <span className="hidden text-xs text-text-muted sm:inline">· {step.desc}</span>
                    {content && <span className="text-xs text-text-muted tabular-nums">({content.length} chars)</span>}
                  </button>
                  {!isExpanded && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="folder_open"
                        aria-label={`Load ${step.file}`}
                        title={`Load ${step.file}`}
                        loading={loading[`load-${step.id}`]}
                        onClick={() => handleLoad(step.id)}
                      />
                      {action}
                    </div>
                  )}
                </div>

                {/* Expanded content */}
                {isExpanded && (
                  <>
                    <div className="translator-editor relative min-w-0 overflow-hidden bg-field">
                      <Editor
                        height="400px"
                        defaultLanguage={step.lang === "text" ? "plaintext" : "json"}
                        value={content}
                        onChange={(v) => {
                          setContent(step.id, v || "");
                          if (step.id === 1) detectMeta(v || "");
                        }}
                        theme={isDark ? "vs-dark" : "vs"}
                        options={EDITOR_OPTIONS}
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(step.id)}
                        disabled={!content}
                        aria-label={`Copy ${step.label} payload`}
                        title={copied === `translator-step-${step.id}` ? "Copied" : `Copy ${step.label} payload`}
                        className="absolute right-2 top-2 z-10 inline-flex size-7 items-center justify-center rounded-[6px] bg-surface-2 border border-border text-text-muted hover:text-text-main hover:bg-surface-3 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          {copied === `translator-step-${step.id}` ? "check" : "content_copy"}
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 p-4">
                      <Button size="sm" variant="secondary" icon="folder_open" loading={loading[`load-${step.id}`]} onClick={() => handleLoad(step.id)}>Load</Button>
                      <Button size="sm" variant="secondary" icon="data_object" onClick={() => handleFormat(step.id)}>Format</Button>
                      {action}
                    </div>
                  </>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
