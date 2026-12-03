import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { getProviderAlias } from "@/shared/constants/providers";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";

export function getAddedModelIds({ providerId, kind = "llm", providerNode, customModels = [], modelAliases = {}, disabled = {} }) {
  const providerAlias = kind === "embedding" && providerNode?.type === "custom-embedding"
    ? providerNode.prefix || providerId
    : getProviderAlias(providerId);
  const builtInModels = getModelsByProviderId(providerId).filter((model) =>
    kind !== "llm" && model.kinds ? model.kinds.includes(kind) : getModelKind(model, "llm") === kind,
  );
  // Match CompatibleModelsSection for chat and ModelsCard for media.
  const customRows = getProviderCustomModelRows({
    customModels, modelAliases, providerAlias, builtInModels, type: kind,
    includeLegacyAliases: kind === "llm",
  });
  const disabledIds = new Set(kind === "llm" ? disabled[providerAlias] || [] : []);
  return [
    ...builtInModels.filter((model) => !disabledIds.has(model.id)).map((model) => model.id),
    ...customRows.map((model) => model.id),
  ];
}

export function getAddedModelCount(options) {
  return getAddedModelIds(options).length;
}
