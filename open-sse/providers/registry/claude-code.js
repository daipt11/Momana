export default {
  id: "claude-code",
  priority: 45,
  alias: "ccl",
  category: "apikey",
  keyless: true,
  display: {
    name: "Claude Code (local)",
    icon: "terminal",
    color: "#D97757",
    textIcon: "CC",
    website: "https://code.claude.com",
    notice: { text: "Runs the claude CLI installed on this machine. Sign in with Claude Code on the host first; Momana never sees the login. Personal use only: do not serve other people through a Claude subscription." },
  },
  transport: { baseUrl: "claude-code://local", format: "claude", quirks: { claudeSupportedToolTypes: ["custom"] } },
  passthroughModels: true,
  serviceKinds: ["llm"],
  models: [
    { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
    { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
    { id: "claude-fable-5-2", name: "Claude Fable 5.2" },
  ],
};
