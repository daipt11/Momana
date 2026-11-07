// CLI Tools configuration
export const CLI_TOOLS = {
  claude: {
    id: "claude",
    name: "Claude Code",
    image: "/providers/claude.png",
    color: "#D97757",
    description: "Anthropic Claude Code CLI",
    configType: "env",
    envVars: {
      baseUrl: "ANTHROPIC_BASE_URL",
      model: "ANTHROPIC_MODEL",
      opusModel: "ANTHROPIC_DEFAULT_OPUS_MODEL",
      sonnetModel: "ANTHROPIC_DEFAULT_SONNET_MODEL",
      fableModel: "ANTHROPIC_DEFAULT_FABLE_MODEL",
      haikuModel: "ANTHROPIC_DEFAULT_HAIKU_MODEL",
    },
    modelAliases: ["default", "sonnet", "opus", "fable", "haiku", "opusplan"],
    settingsFile: "~/.claude/settings.json",
    defaultModels: [
      { id: "fable", name: "Claude Fable", alias: "fable", envKey: "ANTHROPIC_DEFAULT_FABLE_MODEL", defaultValue: "cc/claude-fable-5" },
      { id: "opus", name: "Claude Opus", alias: "opus", envKey: "ANTHROPIC_DEFAULT_OPUS_MODEL", defaultValue: "cc/claude-opus-5" },
      { id: "sonnet", name: "Claude Sonnet", alias: "sonnet", envKey: "ANTHROPIC_DEFAULT_SONNET_MODEL", defaultValue: "cc/claude-sonnet-5" },
      { id: "haiku", name: "Claude Haiku", alias: "haiku", envKey: "ANTHROPIC_DEFAULT_HAIKU_MODEL", defaultValue: "cc/claude-haiku-4-5-20251001" },
    ],
  },
  openclaw: {
    id: "openclaw",
    name: "Open Claw",
    image: "/providers/openclaw.png",
    color: "#FF6B35",
    description: "Open Claw AI Assistant",
    configType: "custom",
  },
  codex: {
    id: "codex",
    name: "OpenAI Codex CLI / App",
    image: "/providers/codex.png",
    color: "#10A37F",
    description: "OpenAI Codex CLI",
    configType: "custom",
  },
  opencode: {
    id: "opencode",
    name: "OpenCode",
    image: "/providers/opencode.png",
    color: "#E87040",
    description: "OpenCode AI Terminal Assistant",
    configType: "custom",
  },
  cowork: {
    id: "cowork",
    name: "Claude Cowork",
    image: "/providers/claude.png",
    color: "#D97757",
    description: "Claude Desktop Cowork (third-party inference)",
    configType: "custom",
  },
  hermes: {
    id: "hermes",
    name: "Hermes Agent",
    image: "/providers/hermes.png",
    color: "#8B5CF6",
    description: "Nous Research self-improving AI agent",
    configType: "custom",
    // Model slots Hermes supports besides the default ("model:" block).
    // "default" is not listed — the card renders it as the main model picker.
    // Mirrors the "auxiliary" defaults in hermes_cli/config_defaults.py (Hermes 0.21.5):
    // web_extract/session_search no longer call an LLM (their leftover blocks are ignored,
    // so exposing them only invites dead config), MoA slots are preset-driven and not listed.
    roles: [
      { id: "delegation", label: "Delegation (subagents)" },
      { id: "vision", label: "Vision" },
      { id: "compression", label: "Compression" },
      { id: "title_generation", label: "Title Generation" },
      { id: "approval", label: "Approval" },
      { id: "skills_hub", label: "Skills Hub" },
      { id: "mcp", label: "MCP" },
      { id: "review", label: "Review (/review subagent)" },
      { id: "memory_query_rewrite", label: "Memory Query Rewrite" },
      { id: "background_review", label: "Background Review" },
      { id: "curator", label: "Curator" },
      { id: "monitor", label: "Monitor" },
      { id: "tts_audio_tags", label: "TTS Audio Tags" },
      { id: "triage_specifier", label: "Triage Specifier" },
      { id: "kanban_decomposer", label: "Kanban Decomposer" },
      { id: "profile_describer", label: "Profile Describer" },
      { id: "goal_judge", label: "Goal Judge" },
    ],
  },
  "grok-build": {
    id: "grok-build",
    name: "Grok Build",
    image: "/providers/grok-cli.png",
    color: "#1DA1F2",
    description: "xAI Grok Build TUI coding agent",
    configType: "custom",
    docsUrl: "https://x.ai/cli",
    defaultCommand: "grok",
    notes: [
      {
        type: "info",
        text: "Grok Build uses ~/.grok/config.toml. 9Router writes a [model.9router] custom model and sets it as the default.",
      },
      {
        type: "info",
        text: "After Apply, run grok (or /model 9router) to use the routed model. Switch back anytime with /model grok-build.",
      },
      {
        type: "warning",
        text: "Config path: Linux/macOS ~/.grok/config.toml • Windows %USERPROFILE%\\.grok\\config.toml",
      },
    ],
  },
  pi: {
    id: "pi",
    name: "Pi (pi-coding-agent)",
    image: "/providers/pi.svg",
    color: "#6366F1",
    description: "Pi coding agent — minimal, extensible agent harness (pi.dev)",
    configType: "custom",
    docsUrl: "https://pi.dev",
    notes: [
      {
        type: "info",
        text: "Pi uses ~/.pi/agent/models.json. 9Router is configured under providers.9router as an OpenAI-compatible endpoint.",
      },
    ],
  },

};

// Get all provider models for mapping dropdown
export const getProviderModelsForMapping = (providers) => {
  const result = [];
  providers.forEach(conn => {
    if (conn.isActive && (conn.testStatus === "active" || conn.testStatus === "success")) {
      result.push({
        connectionId: conn.id,
        provider: conn.provider,
        name: conn.name,
        models: conn.models || [],
      });
    }
  });
  return result;
};
