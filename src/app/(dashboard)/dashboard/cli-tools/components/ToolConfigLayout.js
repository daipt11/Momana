import { Button } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

export function previewKey(selectedApiKey) {
  // Inline previews are visible by default; keep real keys in the existing manual-config flow.
  return selectedApiKey?.trim() ? "<API_KEY_FROM_DASHBOARD>" : undefined;
}

export default function ToolConfigLayout({ children, configs = [], className = "" }) {
  const { copied, copy } = useCopyToClipboard();

  return (
    <div className={`min-w-0 ${configs.length ? "grid items-start gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : ""} ${className}`}>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
      {configs.length > 0 && (
        <aside aria-label="Manual config preview" className="min-w-0 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Manual config preview</p>
          {configs.map(({ filename, content }) => (
            <section key={filename} className="min-w-0 overflow-hidden rounded-lg border border-border bg-field">
              <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-3 py-2">
                <h2 className="min-w-0 break-all font-mono text-xs font-medium text-text-main">{filename}</h2>
                <Button size="xs" variant="secondary" icon={copied === filename ? "check" : "content_copy"} onClick={() => copy(content, filename)} aria-label={`Copy preview of ${filename}`}>
                  {copied === filename ? "Copied" : "Copy"}
                </Button>
              </div>
              <pre tabIndex={0} aria-label={`Preview of ${filename}`} className="max-h-[32rem] min-w-0 overflow-auto p-4 font-mono text-xs leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                <code>{content}</code>
              </pre>
            </section>
          ))}
        </aside>
      )}
    </div>
  );
}
