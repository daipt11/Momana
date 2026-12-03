export const CLI_INSTALL_GUIDES = {
  claude: { platform: "macOS / Linux / Windows", command: "npm install -g @anthropic-ai/claude-code", verify: "claude" },
  codex: { platform: "macOS / Linux / Windows", command: "npm install -g @openai/codex", verify: "codex" },
  opencode: { platform: "macOS / Linux", command: "npm install -g opencode-ai", verify: "opencode" },
  pi: { command: "curl -fsSL https://pi.dev/install.sh | sh  # or: npm install -g --ignore-scripts @earendil-works/pi-coding-agent" },
  "grok-build": { command: "curl -fsSL https://x.ai/cli/install.sh | bash" },
  hermes: { command: "curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh | bash" },
  cowork: { instructions: "Open Claude Desktop \u2192 Help \u2192 Troubleshooting \u2192 Enable Developer mode \u2192 Configure third-party inference, then return here." },
};

export default function ToolInstallationGuide({ tool, fallbackCommand }) {
  const guide = CLI_INSTALL_GUIDES[tool.id] || { command: fallbackCommand };

  return (
    <div className="min-w-0 space-y-3 text-sm text-text-muted">
      {guide.instructions && <p>{guide.instructions}</p>}
      {guide.command && (
        <div>
          <p className="mb-1">{guide.platform || "Install command"}:</p>
          <code className="block max-w-full overflow-x-auto whitespace-nowrap rounded-lg border border-border bg-field p-3 font-mono text-xs text-text-main">{guide.command}</code>
        </div>
      )}
      {guide.verify && <p>After installation, run <code className="font-mono text-text-main">{guide.verify}</code> to verify.</p>}
      {tool.id === "codex" && (
        <p className="border-t border-border pt-2 text-xs">Codex reads custom providers from <code className="font-mono text-text-main">~/.codex/config.toml</code>. Click &quot;Apply&quot; to auto-configure.</p>
      )}
      {tool.docsUrl && <p className="text-xs">Docs: <a href={tool.docsUrl} target="_blank" rel="noreferrer" className="break-all text-primary-ink hover:underline">{tool.docsUrl}</a></p>}
    </div>
  );
}
