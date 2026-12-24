"use client";

import { useState } from "react";
import { Button, Input, Modal } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { RELAY_PLATFORMS } from "./relayPlatforms";

const DEPLOY_STEPS = ["Create an API token", "Paste token", "Deploy relay"];

export function DeploySteps({ current = 1 }) {
  return (
    <ol aria-label="Relay deployment steps" className="flex flex-wrap gap-2">
      {DEPLOY_STEPS.map((label, index) => (
        <li key={label} aria-current={current === index + 1 ? "step" : undefined} className="flex items-center gap-2 rounded-md bg-field px-3 py-2 text-xs">
          <span className={`grid size-5 place-items-center rounded-full font-semibold ${current === index + 1 ? "bg-primary text-on-primary" : "bg-surface-3 text-text-main"}`}>
            {index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

// Mount with key={platform} so the typed token is dropped on close.
export default function RelayDeployModal({ platform, isOpen, onClose, onDeployed }) {
  const config = RELAY_PLATFORMS[platform];
  const [form, setForm] = useState(() => ({ ...config?.initial }));
  const [deploying, setDeploying] = useState(false);
  const notify = useNotificationStore();

  if (!config) return null;

  const ready = config.fields.every((field) => !field.required || form[field.key].trim());

  const close = () => {
    if (!deploying) onClose();
  };

  const deploy = async () => {
    if (!ready) return;
    setDeploying(true);
    try {
      const res = await fetch(config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        await onDeployed(data);
      } else {
        notify.error(data.error || "Deploy failed");
      }
    } catch (error) {
      console.log(`Error deploying ${platform} relay:`, error);
      notify.error("Deploy failed");
    } finally {
      setDeploying(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title={config.title} onClose={close} size="lg">
      <div className="flex flex-col gap-4">
        <DeploySteps current={ready ? 3 : 2} />
        <div className="rounded-xl bg-surface-2 border border-border p-4 flex flex-col gap-1.5">
          <p className="text-sm font-semibold text-text-main">{config.heading}</p>
          <p className="text-xs text-text-muted">{config.description}</p>
          <ul className="text-xs text-text-muted list-disc pl-4 space-y-0.5">
            {config.info.map((item) => <li key={item}>{item}</li>)}
          </ul>
          {config.steps && (
            <div className="mt-2 pt-2 border-t border-border-subtle text-xs text-text-muted">
              <p className="font-semibold text-text-main mb-1">{config.stepsTitle}</p>
              <ol className="list-decimal pl-4 space-y-0.5">
                {config.steps.map((step, index) => <li key={index}>{step}</li>)}
              </ol>
            </div>
          )}
        </div>
        {config.fields.map(({ key, label, type, placeholder, hint }) => (
          <Input
            key={key}
            label={label}
            type={type}
            placeholder={placeholder}
            hint={hint}
            value={form[key]}
            onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
          />
        ))}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-2">
          <Button size="sm" fullWidth onClick={deploy} disabled={!ready || deploying}>
            {deploying ? config.busyLabel : config.submitLabel}
          </Button>
          <Button size="sm" fullWidth variant="ghost" onClick={close} disabled={deploying}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
