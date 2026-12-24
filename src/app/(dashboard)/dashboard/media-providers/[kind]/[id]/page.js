"use client";

import { useParams, notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Card, Badge, Button, PageHeader, AddCustomEmbeddingModal, NoAuthProxyCard, ProviderInfoCard, ConfirmModal } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS, OAUTH_PROVIDERS, isCustomEmbeddingProvider } from "@/shared/constants/providers";
import ConnectionsCard from "@/app/(dashboard)/dashboard/providers/components/ConnectionsCard";
const WEB_LOGIN_PROVIDERS = new Set();
import { markProviderViewed } from "@/app/(dashboard)/dashboard/providers/recentProviders";
import ModelsCard from "@/app/(dashboard)/dashboard/providers/components/ModelsCard";
import { KIND_EXAMPLE_CONFIG } from "./components/exampleShared";
import { EmbeddingExampleCard } from "./components/EmbeddingExampleCard";
import { TtsExampleCard } from "./components/TtsExampleCard";
import { GenericExampleCard } from "./components/GenericExampleCard";
import { SttExampleCard } from "./components/SttExampleCard";
import { useNotificationStore } from "@/store/notificationStore";

// MediaProviderDetailPage
export default function MediaProviderDetailPage() {
  const { kind, id } = useParams();
  const router = useRouter();
  const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kind);
  const isCustom = isCustomEmbeddingProvider(id) && kind === "embedding";

  const handleDeleteCustom = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/provider-nodes/${id}`, { method: "DELETE" });
      if (res.ok) return router.push(`/dashboard/media-providers/${kind}`);
      const err = await res.json().catch(() => ({}));
      notify.error(err.error || "Failed to delete");
    } catch (error) {
      console.log("Error deleting custom embedding node:", error);
      notify.error("Failed to delete");
    }
    setDeleting(false);
  };

  const [customNode, setCustomNode] = useState(null);
  const [customLoading, setCustomLoading] = useState(isCustom);
  const [showEditModal, setShowEditModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const notify = useNotificationStore();

  useEffect(() => markProviderViewed(id), [id]);

  // Fetch custom node info from API for custom embedding nodes
  useEffect(() => {
    if (!isCustom) return;
    let cancelled = false;
    fetch("/api/provider-nodes", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setCustomNode((d.nodes || []).find((n) => n.id === id) || null);
        setCustomLoading(false);
      })
      .catch(() => { if (!cancelled) setCustomLoading(false); });
    return () => { cancelled = true; };
  }, [id, isCustom]);

  if (!kindConfig) return notFound();

  const builtInProvider = AI_PROVIDERS[id];

  // For custom embedding nodes, build a synthetic provider object
  const provider = isCustom
    ? (customNode ? { id, name: customNode.name || "Custom Embedding", color: "var(--color-text-muted)", textIcon: "CE" } : null)
    : builtInProvider;

  if (!isCustom && !builtInProvider) return notFound();
  if (isCustom && !customLoading && !customNode) return notFound();
  if (isCustom && customLoading) {
    return <div className="text-text-muted text-sm py-12 text-center">Loading...</div>;
  }

  const kinds = isCustom ? ["embedding"] : (provider.serviceKinds ?? ["llm"]);
  if (!isCustom && !kinds.includes(kind)) return notFound();

  const hasProviderConfig = !isCustom && (provider.searchConfig || provider.fetchConfig || provider.ttsConfig || provider.sttConfig || provider.embeddingConfig || provider.systemoneConfig || provider.searchViaChat);
  const providerConfig = hasProviderConfig && (
    kind === "webFetch" ? provider.fetchConfig
      : kind === "tts" ? provider.ttsConfig
      : kind === "stt" ? provider.sttConfig
      : kind === "embedding" ? provider.embeddingConfig
      : kind === "systemone" ? provider.systemoneConfig
      : provider.searchConfig || {
        mode: "chat-completions",
        defaultModel: provider.searchViaChat?.defaultModel,
        pricingUrl: provider.searchViaChat?.pricingUrl,
        freeTier: provider.searchViaChat?.freeTier,
      }
  );
  const hasExamples = kind === "embedding" || kind === "tts" || (!isCustom && (kind === "stt" || KIND_EXAMPLE_CONFIG[kind]));

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* Back */}
      <div className="min-w-0 [&>div:last-child]:mb-2">
        <Link
          href={`/dashboard/media-providers/${kind}`}
          className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text-main transition-colors mb-4"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          {kindConfig.label}
        </Link>

        <PageHeader
          title={
            <span className="flex min-w-0 items-center gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface-3" aria-hidden="true">
                <ProviderIcon
                  src={`/providers/${provider.id}.png`}
                  alt=""
                  size={36}
                  className="max-h-9 max-w-9 rounded-md object-contain"
                  fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
                  fallbackColor={provider.color}
                />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{provider.name}</span>
            </span>
          }
          subtitle={
            <span className="flex flex-wrap items-center gap-2">
              {isCustom && <Badge variant="default">Custom · <code>{customNode?.prefix}</code></Badge>}
              {kinds.map((k) => (
                <Badge key={k} variant={k === kind ? "primary" : "default"}>
                  {k.toUpperCase()}
                </Badge>
              ))}
            </span>
          }
          actions={
            <>
              {!isCustom && provider.notice?.apiKeyUrl && (
                <a
                  href={provider.notice.apiKeyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-primary-ink hover:underline"
                >
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                  Get API Key
                </a>
              )}
              {isCustom && (
                <>
                  <Button size="sm" variant="secondary" icon="edit" onClick={() => setShowEditModal(true)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="secondary" icon="delete" onClick={() => setConfirmDelete(true)}>
                    Delete
                  </Button>
                </>
              )}
            </>
          }
        />
      </div>

      {/* Kind-specific notice (e.g. codex/image requires Plus) */}
      {!isCustom && provider.kindNotice?.[kind] && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-surface-2 border border-border text-warning">
          <span className="material-symbols-outlined text-[20px] mt-0.5">warning</span>
          <p className="text-sm">{provider.kindNotice[kind]}</p>
        </div>
      )}

      {/* Provider notice text (only when there's actual text content) */}
      {!isCustom && provider.notice?.text && !provider.deprecated && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2 sm:flex-row sm:items-center">
          <span className="material-symbols-outlined text-[16px] text-info shrink-0">info</span>
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-info">{provider.notice.text}</p>
          {provider.notice.apiKeyUrl && (
            <a
              href={provider.notice.apiKeyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex justify-center rounded-md bg-surface-2 px-2 py-1 text-xs font-medium text-text-main transition-colors hover:bg-surface-2 sm:py-0.5"
            >
              Get API Key →
            </a>
          )}
        </div>
      )}

      <div className={`grid min-w-0 items-start gap-6 ${providerConfig || hasExamples ? "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}>
        <div className="flex min-w-0 flex-col gap-6">
          {!isCustom && provider.noAuth ? (
            <NoAuthProxyCard providerId={id} />
          ) : kind === "stt" && OAUTH_PROVIDERS[id] ? (
            <Card padding="none" className="p-4 sm:p-6">
              <h2 className="mb-2 font-heading text-xl font-semibold">Connections</h2>
              <p className="mb-3 text-sm text-text-muted">This service shares your existing OAuth connections.</p>
              <Link href={`/dashboard/providers/${id}`} className="text-sm text-primary-ink hover:underline">Manage OAuth connections →</Link>
            </Card>
          ) : (
            <ConnectionsCard providerId={id} isOAuth={false} loginProviderId={null} />
          )}

          {/* For TTS and web, the provider is the model. */}
          {kind !== "tts" && kind !== "webSearch" && kind !== "webFetch" && (
            <ModelsCard
              providerId={id}
              kindFilter={kind}
              providerAliasOverride={isCustom ? customNode?.prefix : undefined}
            />
          )}
        </div>
        {(providerConfig || hasExamples) && (
          <div className="flex min-w-0 flex-col gap-6">
            {providerConfig && <ProviderInfoCard config={providerConfig} provider={provider} title={`${kindConfig.label} Config`} />}
            {kind === "embedding" && <EmbeddingExampleCard providerId={id} customAlias={customNode?.prefix} />}
            {kind === "tts" && <TtsExampleCard providerId={id} />}
            {kind === "stt" && !isCustom && <SttExampleCard providerId={id} />}
            {!isCustom && KIND_EXAMPLE_CONFIG[kind] && <GenericExampleCard providerId={id} kind={kind} />}
          </div>
        )}
      </div>

      {isCustom && (
        <AddCustomEmbeddingModal
          isOpen={showEditModal}
          node={customNode}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setCustomNode(updated);
            setShowEditModal(false);
          }}
        />
      )}
      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => !deleting && setConfirmDelete(false)}
        onConfirm={handleDeleteCustom}
        title="Delete Custom Embedding node"
        message="Delete this Custom Embedding node?"
        confirmText="Delete"
        loading={deleting}
      />
    </div>
  );
}
