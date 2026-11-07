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
          <button key={id} type="button" disabled={busy} onClick={() => onAdd(id)} className="flex items-center gap-3 rounded-lg p-3 text-left hover:bg-surface-2 disabled:opacity-50">
            <Image src={CLI_TOOLS[id].image} alt="" width={32} height={32} className="size-8 object-contain" />
            <span>{CLI_TOOLS[id].name}</span>
          </button>
        ))}
        {!available.length && <p className="text-text-muted">All tools have been added.</p>}
      </div>
    </Modal>
  );
}
