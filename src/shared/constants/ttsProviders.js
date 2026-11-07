/**
 * TTS Provider Configuration
 * Centralized config for TTS provider UI behavior
 */
export const TTS_PROVIDER_CONFIG = {

  "openai": {
    hasLanguageDropdown: false,
    hasModelSelector: true,
    hasBrowseButton: false,
    voiceSource: "hardcoded",
    modelKey: "openai-tts-models",
    voiceKey: "openai-tts-voices",
    voicesPerModel: true,
  },
  "openrouter": {
    hasLanguageDropdown: false,
    hasModelSelector: true,
    hasBrowseButton: false,
    voiceSource: "hardcoded",
    modelKey: "openrouter-tts-models",
    voiceKey: "openrouter-tts-voices",
    voicesPerModel: true,
  },
  "elevenlabs": {
    hasLanguageDropdown: false,
    hasModelSelector: true,
    hasBrowseButton: true,
    hasVoiceIdInput: true, // allow manual voice id entry
    voiceSource: "api-language", // grouped by language from backend
    modelKey: "elevenlabs-tts-models",
    apiEndpoint: "/api/media-providers/tts/elevenlabs/voices",
  },
  "edge-tts": {
    hasLanguageDropdown: false,
    hasModelSelector: false,
    hasBrowseButton: true,
    voiceSource: "api-language", // from API with language picker
  },

  "ollama-local": {
    hasLanguageDropdown: false,
    hasModelSelector: true,
    hasBrowseButton: false,
    hasVoiceIdInput: true,
    voiceSource: "hardcoded",
    modelKey: "ollama-local-tts-models",
    voiceKey: "ollama-local-tts-voices",
    voicesPerModel: true,
    defaultVoiceId: "default",
    defaultFormat: "wav",
    formatOptions: [
      { value: "wav", label: "WAV (Binary)" },
      { value: "pcm", label: "PCM (Raw)" },
    ],
  },
  // ── Config-driven providers (load models from providers.js → ttsConfig.models) ──
  "nvidia": {
    hasModelSelector: true,
    hasBrowseButton: false,
    hasVoiceIdInput: true,
    voiceSource: "config",
  },

  "deepgram": {
    hasModelSelector: false,
    hasBrowseButton: true,
    voiceSource: "api-language",
    apiEndpoint: "/api/media-providers/tts/deepgram/voices",
  },

  "gemini": {
    hasLanguageDropdown: false,
    hasLanguageHint: true, // sends body.language to guide TTS pronunciation
    hasModelSelector: true,
    hasBrowseButton: false,
    voiceSource: "hardcoded",
    modelKey: "gemini-tts-models",
    voiceKey: "gemini-tts-voices",
    voicesPerModel: true,
  },

};
