"use client";

import Image from "next/image";
import { Modal } from "@/shared/components";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import { CLI_TOOL_WHITELIST } from "../addedTools";

export default function AddToolModal({ isOpen, onClose, added, onAdd, busy }) {
  const available = CLI_TOOL_WHITELIST.filter((id) => !added.includes(id));
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add configuration">
      <div className="flex flex-col gap-2">
        {available.map((id) => (
          <button
            key={id}
            type="button"
            disabled={busy}
            onClick={() => onAdd(id)}
            className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:bg-surface-2 disabled:opacity-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Image src={CLI_TOOLS[id].image} alt="" width={28} height={28} className="size-7 shrink-0 object-contain" />
              <div className="min-w-0">
                <p className="break-words font-heading text-base font-semibold text-text-main">{CLI_TOOLS[id].name}</p>
                {CLI_TOOLS[id].description && (
                  <p className="mt-1 text-xs text-text-muted">
                    {CLI_TOOLS[id].description.replace(" — ", " · ")}
                  </p>
                )}
              </div>
            </div>
            <span className="material-symbols-outlined text-[16px] text-text-muted">arrow_forward</span>
          </button>
        ))}
        {!available.length && <p className="text-sm text-text-muted">All tools have been added.</p>}
      </div>
    </Modal>
  );
}
