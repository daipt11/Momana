import { CLI_TOOLS } from "./cliTools.js";

export const SKILL_AGENT_PRESETS = [
  {
    id: "global",
    name: "Global (all agents)",
    dir: "~/.agents/skills",
    detectDir: "~",
    readsAgentsDir: false,
    note: "Codex, OpenCode, Pi and Gemini CLI load every skill here. Claude Code and Hermes do not.",
  },
  { id: "claude", name: "Claude Code", dir: "~/.claude/skills", detectDir: "~/.claude", readsAgentsDir: false },
  {
    id: "codex",
    name: "Codex",
    dir: "~/.codex/skills",
    detectDir: "~/.codex",
    readsAgentsDir: true,
    note: "Codex marks ~/.codex/skills as deprecated; prefer Global for skills Codex should see.",
  },
  {
    id: "opencode",
    name: "OpenCode",
    dir: "~/.config/opencode/skills",
    detectDir: "~/.config/opencode",
    readsAgentsDir: true,
    note: "OpenCode also loads ~/.claude/skills (Claude Code skills).",
  },
  { id: "hermes", name: "Hermes Agent", dir: "~/.hermes/skills", detectDir: "~/.hermes", readsAgentsDir: false },
  { id: "pi", name: "Pi", dir: "~/.pi/agent/skills", detectDir: "~/.pi", readsAgentsDir: true },
  {
    id: "gemini",
    name: "Gemini CLI",
    dir: "~/.gemini/skills",
    detectDir: "~/.gemini",
    readsAgentsDir: true,
    note: "On a name clash Gemini prefers the Global copy.",
  },
].map((preset) => ({ ...preset, image: CLI_TOOLS[preset.id]?.image }));

export const CURATED_SKILL_REPOS = [
  "anthropics/skills",
  "vercel-labs/agent-skills",
  "vercel-labs/skills",
  "ComposioHQ/awesome-claude-skills",
  "obra/superpowers",
];
