"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { Button, Modal } from "@/shared/components";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import AddCompatibleModal from "./AddCompatibleModal";
import { getCatalogGroups } from "../addedProviders";

export default function AddProviderModal({ connections, onClose, onCreated }) {
  const [tab, setTab] = useState("custom");
  const [variant, setVariant] = useState(null);
  const groups = getCatalogGroups(AI_PROVIDERS, connections);

  if (variant) return (
    <AddCompatibleModal variant={variant} isOpen onClose={onClose} onCreated={onCreated} />
  );

  return (
    <Modal isOpen title="Add provider" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex gap-2" role="tablist" aria-label="Provider source">
          {[['custom', 'Custom (base URL)'], ['catalog', 'Catalog']].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-3 py-2 text-sm ${tab === id ? 'bg-primary/10 text-primary' : 'text-text-muted'}`}>{label}</button>
          ))}
        </div>
        <div role="tabpanel" className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
          {tab === "custom" ? (
            <>
              <Button onClick={() => setVariant("openai")}>OpenAI-compatible</Button>
              <Button variant="secondary" onClick={() => setVariant("anthropic")}>Anthropic-compatible</Button>
            </>
          ) : groups.length === 0 ? <p>All catalog providers have been added.</p> : groups.map(group => (
            <section key={group.id}>
              <h3 className="mb-2 font-semibold">{group.label}</h3>
              <div className="flex flex-wrap gap-2">
                {group.providers.map(provider => (
                  <Link key={provider.id} href={`/dashboard/providers/${provider.id}`} onClick={onClose} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-primary/10">{provider.name}</Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </Modal>
  );
}

AddProviderModal.propTypes = {
  connections: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};
