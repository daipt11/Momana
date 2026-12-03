"use client";

import { useState } from "react";
import { Input } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { requestSkills } from "../skillsClient";
import SkillsForm from "./SkillsForm";

function formatSettingsToast(result) {
  const change = result.libraryChange;
  if (!change) return "Skills settings saved";
  const parts = [];
  if (change.moved.length) parts.push(`${change.moved.length} moved`);
  if (change.skipped.length) parts.push(`${change.skipped.length} skipped`);
  if (change.repointed) parts.push(`${change.repointed} links repointed`);
  if (change.left) parts.push(`${change.left} links left`);
  return parts.length ? `Library updated: ${parts.join(", ")}.` : "Skills settings saved";
}

export default function SkillsSettingsModal({ settings, busy, run, onClose }) {
  const [libraryDir, setLibraryDir] = useState(settings.libraryDir);
  const [moveSkills, setMoveSkills] = useState(true);
  const [repointLinks, setRepointLinks] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [clear, setClear] = useState(false);
  const changed = libraryDir.trim() !== settings.libraryDir;

  async function save() {
    const body = {
      ...(changed && { libraryDir: libraryDir.trim(), moveSkills, repointLinks: moveSkills || repointLinks }),
      ...(clear ? { githubToken: null } : githubToken.trim() ? { githubToken: githubToken.trim() } : {}),
    };
    const result = await run("settings-save", () => requestSkills("/settings", { method: "PUT", body }));
    if (result) {
      useNotificationStore.getState().success(formatSettingsToast(result));
      onClose();
    }
  }

  return (
    <SkillsForm title="Skills settings" submitText="Save settings" onSubmit={save} onClose={onClose}
      disabled={!libraryDir.trim() || (!changed && !clear && !githubToken.trim())} loading={busy === "settings-save"}>
      <Input label="Library directory" required value={libraryDir} onChange={(event) => setLibraryDir(event.target.value)}
        hint={`Current path: ${settings.libraryDirResolved}`} />
      <label className="flex items-start gap-2 text-sm text-text-muted">
        <input type="checkbox" className="mt-0.5 accent-brand-500" checked={moveSkills} disabled={!changed}
          onChange={(event) => setMoveSkills(event.target.checked)} />
        Move existing skills to the new folder
      </label>
      <label className="flex items-start gap-2 text-sm text-text-muted">
        <input type="checkbox" className="mt-0.5 accent-brand-500" checked={moveSkills || repointLinks} disabled={!changed || moveSkills}
          onChange={(event) => setRepointLinks(event.target.checked)} />
        Re-point existing links to skills found in the new library
      </label>
      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <Input label={settings.hasGithubToken ? "Replace GitHub token" : "GitHub token (optional)"}
          type="password" autoComplete="off" disabled={clear} value={githubToken}
          onChange={(event) => setGithubToken(event.target.value)}
          hint={settings.hasGithubToken ? "Token set" : "A token raises GitHub’s rate limit."} />
        {settings.hasGithubToken && (
          <label className="flex items-center gap-2 text-sm text-text-muted">
            <input type="checkbox" className="accent-brand-500" checked={clear} onChange={(event) => {
              setClear(event.target.checked);
              if (event.target.checked) setGithubToken("");
            }} />
            Clear saved token
          </label>
        )}
      </div>
    </SkillsForm>
  );
}
