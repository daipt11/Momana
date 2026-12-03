"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { Modal } from "@/shared/components";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import AddCompatibleModal from "./AddCompatibleModal";
import { getCatalogGroups } from "../addedProviders";

export default function AddProviderModal({ connections, onClose, onCreated }) {
  const [tab, setTab] = useState("custom");
  const groups = getCatalogGroups(AI_PROVIDERS, connections);

  return (
    <Modal isOpen title={tab === "custom" ? "Add custom provider" : "Add provider"} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-bg p-1" role="tablist" aria-label="Provider source">
          {[['custom', 'Custom (base URL)'], ['catalog', 'Catalog']].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:shadow-focus ${tab === id ? 'bg-primary/15 text-primary-ink' : 'text-text-muted hover:bg-surface-2 hover:text-text-main'}`}>{label}</button>
          ))}
        </div>
        <div role="tabpanel" className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
          {tab === "custom" ? (
            <AddCompatibleModal embedded isOpen onClose={onClose} onCreated={onCreated} />
          ) : groups.length === 0 ? <p>All catalog providers have been added.</p> : groups.map(group => (
            <section key={group.id}>
              <h3 className="mb-2 font-heading text-base font-semibold">{group.label}</h3>
              <div className="flex flex-wrap gap-2">
                {group.providers.map(provider => (
                  <Link key={provider.id} href={`/dashboard/providers/${provider.id}`} onClick={onClose} className="rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-3">{provider.name}</Link>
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
