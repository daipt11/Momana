"use client";

import { useEffect, useState } from "react";
import { Card, Button, Badge, PageHeader } from "@/shared/components";
import { useTheme } from "@/shared/hooks/useTheme";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import dynamic from "next/dynamic";
import { MONACO_VS_PATH } from "@/shared/constants/monaco";
import { useNotificationStore } from "@/store/notificationStore";
import { createLatestOnly } from "./latestOnly";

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

const CONTENT_STATE_VARIANTS = { Empty: "neutral", Loaded: "info", Edited: "warning" };

// Provider/format detection from the model field; `raw` records which text the result belongs to.
async function detect(raw) {
  const body = JSON.parse(raw);
  const res = await fetch("/api/translator/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step: 1, body })
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return { ...data.result, raw };
}

function MetaBadge({ label, value, variant = "default" }) {
  const isMono = label === "provider" || label === "model";
  return (
    <Badge variant={variant} size="md" className="h-auto! min-h-6 max-w-full py-1 text-xs">
      <span className="text-text-muted font-sans text-xs">{label}:</span>
      {isMono ? <code className="min-w-0 break-all font-mono">{value || "Not detected"}</code> : <span>{value || "Not detected"}</span>}
    </Badge>
  );
}

function StagePicker({ stages, active, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {stages.map(([id, name]) => (
        <Button key={id} size="sm" variant={id === active ? "primary" : "ghost"} aria-pressed={id === active} onClick={() => onChange(id)}>
          {name}
        </Button>
      ))}
    </div>
  );
}

export default function TranslatorPage() {
  const { isDark } = useTheme();
  const [contents, setContents] = useState({});
  const [clientStep, setClientStep] = useState(1);
  const [responseStep, setResponseStep] = useState(5);
  const [collapsed, setCollapsed] = useState({});
  const [loading, setLoading] = useState({});
  // Detected from step 1: { provider, model, sourceFormat, targetFormat }
  const [meta, setMeta] = useState(null);
  // Last value put in each step by Load or a translation step
  const [loaded, setLoaded] = useState({});
  const [detector] = useState(() => createLatestOnly(detect, setMeta, 500));
  const notify = useNotificationStore();

  useEffect(() => () => detector.cancel(), [detector]);

  const setLoad = (key, val) => setLoading(prev => ({ ...prev, [key]: val }));
  const setContent = (id, val) => setContents(prev => ({ ...prev, [id]: val }));
  const loadContent = (id, val) => {
    setContent(id, val);
    setLoaded(prev => ({ ...prev, [id]: val }));
  };
  // Detection may still be debounced, so a step must not read `meta` for older text.
  const currentMeta = async () => {
    const raw = contents[1];
    return !raw || meta?.raw === raw ? meta : detector.now(raw);
  };
  const openNext = (nextId) => {
    if (nextId === 5) setResponseStep(5);
    setCollapsed((prev) => ({ ...prev, [nextId]: false }));
    document.getElementById(`translator-stage-${nextId}`)?.scrollIntoView({ block: window.matchMedia("(min-width: 1024px)").matches ? "nearest" : "start" });
  };

  // Load file from logs/translator/
  const handleLoad = async (stepId) => {
    const step = STEPS.find(s => s.id === stepId);
    setLoad(`load-${stepId}`, true);
    try {
      const res = await fetch(`/api/translator/load?file=${step.file}`);
      const data = await res.json();
      if (data.success) {
        loadContent(stepId, data.content);
        if (stepId === 1) await detector.now(data.content);
      } else {
        notify.error(data.error || "File not found");
      }
    } catch (e) {
      notify.error(e.message);
    }
    setLoad(`load-${stepId}`, false);
  };

  const save = async (file, content) => {
    try {
      const res = await fetch("/api/translator/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, content })
      });
      if (res.ok) return;
    } catch { /* reported below */ }
    notify.error(`Could not save ${file}`);
  };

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
      if (!data.success) { notify.error(data.error || "Translation failed"); return; }
      const str = JSON.stringify(data.result.body, null, 2);
      loadContent(3, str);
      openNext(3);
    } catch (e) {
      notify.error(e.message);
    } finally {
      setLoad("toOpenAI", false);
    }
  };

  // Step 3 → Step 4: OpenAI → target + build URL/headers
  const handleToTarget = async () => {
    setLoad("toTarget", true);
    try {
      const raw = contents[3];
      const openaiBody = JSON.parse(raw);
      // Save input: 3_req_openai.json
      save("3_req_openai.json", raw);
      const detected = await currentMeta();

      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 3, body: { ...openaiBody, provider: detected?.provider, model: detected?.model } })
      });
      const data = await res.json();
      if (!data.success) { notify.error(data.error || "Translation failed"); return; }
      // Embed provider + model so Send works even without meta
      const step4Content = { ...data.result, provider: detected?.provider, model: detected?.model };
      loadContent(4, JSON.stringify(step4Content, null, 2));
      openNext(4);
    } catch (e) {
      notify.error(e.message);
    } finally {
      setLoad("toTarget", false);
    }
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
      const detected = step4.provider && step4.model ? null : await currentMeta();
      const provider = step4.provider || detected?.provider;
      const model = step4.model || detected?.model;

      if (!provider || !model) {
        notify.warning("Missing provider or model. Please run step 1 first to detect them.");
        return;
      }

      const res = await fetch("/api/translator/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, body: step4.body || step4 })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        notify.error(err.error || "Send failed");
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

      loadContent(5, full);
      openNext(5);

      // Save to logs/translator/5_res_provider.txt
      await save("5_res_provider.txt", full);
    } catch (e) {
      notify.error(e.message);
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

  const loadButton = (stepId, label = "Load", panelId = stepId) => (
    <Button
      size="sm"
      variant="secondary"
      icon="folder_open"
      loading={loading[`load-${stepId}`]}
      onClick={() => {
        if (stepId === 1) setClientStep(1);
        setCollapsed((prev) => ({ ...prev, [panelId]: false }));
        handleLoad(stepId);
      }}
    >
      {label}
    </Button>
  );

  const renderPanel = ({ id, stepId, title, format, tabs, action, height = "400px" }) => {
    const step = STEPS[stepId - 1];
    const content = contents[stepId] || "";
    const contentState = !content ? "Empty" : content === loaded[stepId] ? "Loaded" : "Edited";
    const isCopied = copied === `translator-step-${stepId}`;
    const isCollapsed = Boolean(collapsed[id]);

    return (
      <section id={`translator-stage-${id}`} aria-label={title} className="min-w-0 scroll-mt-20">
        <Card padding="none" className="flex h-full min-w-0 flex-col overflow-hidden">
          <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border bg-surface-2 px-4 py-2">
            <h2 className="text-sm font-semibold">{title}</h2>
            <Badge variant={format ? "primary" : "neutral"}>{format || (step.lang === "json" ? "JSON" : "Text")}</Badge>
            {id === 5 && tabs}
            <Button
              type="button"
              size="xs"
              variant="ghost"
              icon={isCopied ? "check" : "content_copy"}
              onClick={() => handleCopy(stepId)}
              disabled={!content}
              aria-label={`Copy ${step.label} payload`}
              title={isCopied ? "Copied" : `Copy ${step.label} payload`}
              className="ml-auto"
            />
            <Button
              type="button"
              size="xs"
              variant="ghost"
              icon={isCollapsed ? "expand_more" : "expand_less"}
              aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${title} editor`}
              aria-expanded={!isCollapsed}
              aria-controls={`translator-editor-${id}`}
              onClick={() => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))}
            />
          </div>
          <div id={`translator-editor-${id}`} hidden={isCollapsed} className="translator-editor min-w-0 overflow-hidden bg-field">
            {!isCollapsed && (
              <Editor
                key={stepId}
                height={height}
                defaultLanguage={step.lang === "text" ? "plaintext" : "json"}
                value={content}
                onChange={(v) => {
                  setContent(stepId, v || "");
                  if (stepId === 1) detector.schedule(v || "");
                }}
                theme={isDark ? "vs-dark" : "vs"}
                options={{ ...EDITOR_OPTIONS, ariaLabel: `${step.label} editor` }}
              />
            )}
          </div>
          {id === 1 && <div className="border-t border-border px-3 py-2">{tabs}</div>}
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
            {stepId !== 1 && loadButton(stepId, "Load", id)}
            <Button size="sm" variant="secondary" icon="data_object" onClick={() => handleFormat(stepId)}>Format</Button>
            {action}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-3 text-xs text-text-muted">
            <code className="min-w-0 break-all font-mono" title={step.desc}>{step.file}</code>
            <Badge variant={CONTENT_STATE_VARIANTS[contentState]} size="sm">{contentState}</Badge>
            {content && <span className="tabular-nums">({content.length} chars)</span>}
          </div>
        </Card>
      </section>
    );
  };

  return (
    <div className="min-w-0">
      <PageHeader
        title="Translator"
        subtitle="Inspect, edit, and replay each payload transformation stage between the client and provider."
      />
      <Card padding="none" className="mb-6 space-y-4 p-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          <MetaBadge label="src" value={meta?.sourceFormat} variant="info" />
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary-ink">arrow_forward</span>
          <MetaBadge label="dst" value={meta?.targetFormat} variant="warning" />
          <MetaBadge label="provider" value={meta?.provider} variant="success" />
          <MetaBadge label="model" value={meta?.model} variant="neutral" />
        </div>
        <div className="flex flex-wrap gap-2">
          {loadButton(1, "Load client request")}
          <Button size="sm" icon="send" loading={loading.send} onClick={handleSend}>Send</Button>
        </div>
      </Card>

      <div className="mb-6 grid min-w-0 gap-4 lg:grid-cols-3">
        {renderPanel({
          id: 1,
          stepId: clientStep,
          title: clientStep === 1 ? "Client request" : "Source body",
          format: meta?.sourceFormat,
          tabs: <StagePicker label="Client request stages" stages={[[1, "Client request"], [2, "Source body"]]} active={clientStep} onChange={setClientStep} />,
          action: clientStep === 1 && <Button size="sm" iconRight="arrow_forward" loading={loading.toOpenAI} onClick={handleToOpenAI}>To OpenAI</Button>,
        })}
        {renderPanel({
          id: 3,
          stepId: 3,
          title: "To OpenAI (pivot)",
          format: "OpenAI",
          action: <Button size="sm" iconRight="arrow_forward" loading={loading.toTarget} onClick={handleToTarget}>To Target</Button>,
        })}
        {renderPanel({ id: 4, stepId: 4, title: "To Target", format: meta?.targetFormat })}
      </div>
      {renderPanel({
        id: 5,
        stepId: responseStep,
        title: "Response",
        tabs: <StagePicker label="Response stages" stages={[[5, "Raw SSE"], [7, "Translated"], [6, "OpenAI (pivot)"]]} active={responseStep} onChange={setResponseStep} />,
        height: "280px",
      })}
    </div>
  );
}
