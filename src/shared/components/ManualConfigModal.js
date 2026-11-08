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
      <div className="flex flex-col gap-4">
        {configs.map((config, index) => (
          <div key={index} className="flex flex-col gap-2">
            <div>
              <span className="text-sm font-medium text-text-main">{config.filename}</span>
            </div>
            <div className="relative">
              <pre className="px-3 py-2 pr-10 bg-surface-2 rounded-md font-mono text-xs overflow-x-auto whitespace-pre-wrap break-all max-h-60 overflow-y-auto border border-border">
                {config.content}
              </pre>
              <button
                type="button"
                onClick={() => copyConfig(config.content, index)}
                aria-label={`Copy ${config.filename}`}
                title={copiedIndex === index ? "Copied" : `Copy ${config.filename}`}
                className="absolute right-1.5 top-1.5 inline-flex size-7 items-center justify-center rounded-[6px] text-text-muted hover:bg-surface-3 hover:text-text-main transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {copiedIndex === index ? "check" : "content_copy"}
                </span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
