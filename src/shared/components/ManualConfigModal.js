"use client";

import { useState } from "react";
import Modal from "./Modal";
import Button from "./Button";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

export default function ManualConfigModal({ isOpen, onClose, title = "Manual Configuration", configs = [] }) {
  const { copy } = useCopyToClipboard();
  const [copiedIndex, setCopiedIndex] = useState(null);

  const copyConfig = (text, index) => {
    copy(text, `manualconfig-${index}`);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="xl">
      <div className="flex min-w-0 flex-col gap-4">
        {configs.map((config, index) => (
          <div key={index} className="relative min-w-0 rounded-xl border border-border bg-bg">
            <div className="flex min-h-12 items-center gap-2 rounded-t-xl border-b border-border bg-surface-2 px-4 py-2">
              <span className="min-w-0 flex-1 break-all font-mono text-xs font-medium text-text-main">{config.filename}</span>
              <button
                type="button"
                onClick={() => copyConfig(config.content, index)}
                aria-label={`Copy ${config.filename}`}
                title={copiedIndex === index ? "Copied" : `Copy ${config.filename}`}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-3 hover:text-text-main focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {copiedIndex === index ? "check" : "content_copy"}
                </span>
              </button>
            </div>
            <pre className="max-h-60 min-w-0 overflow-auto p-4 font-mono text-xs leading-relaxed">
              {config.content}
            </pre>
          </div>
        ))}
      </div>
    </Modal>
  );
}
