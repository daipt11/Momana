# Dashboard UI consistency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the real defects found in the dashboard UI review and bring every visible screen to one interaction standard, without changing the Pathmode visual language.

**Architecture:** Shared primitives first (shell, dialogs), then one task per screen group, run strictly in order in one worktree. Logic with branches goes into small pure `.js` modules tested by vitest (node environment, no DOM); components stay thin.

**Tech Stack:** Next.js (App Router), React, plain JavaScript ESM, Tailwind v4 tokens, Zustand, vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-dashboard-ui-consistency-design.md` (sections S1–S11).

## Global Constraints

- Plain JavaScript only. No new npm dependency. `@/*` maps to `src/*`.
- Do not change files under `open-sse/`, `src/app/api/`, `src/lib/`, `src/sse/`, `cli/`. No API, DB or schema change.
- Never drop an existing control or change what an action sends (URL, method, body), except where the task says so.
- Colours, radii, fonts: existing tokens/classes only (`text-danger`, `bg-surface-2`, `shadow-focus`...). No hard-coded hex. Both themes must work.
- Reuse `src/shared/components` (`Button`, `Input`, `Select`, `Toggle`, `Modal`, `ConfirmModal`, `Badge`, `Card`, `PageHeader`) and `useNotificationStore` from `@/store/notificationStore`.
- UI copy is English, sentence case. Keep existing strings wrapped in `translate()` wrapped.
- Never print or log API keys, tokens, proxy credentials or passwords; keys on screen stay masked unless the user already revealed them.
- Usable at 390px width; every new control works by keyboard and has an accessible name.
- Comments only for a "why" the code cannot show.
- Unit tests go in `tests/unit/`, import through `@/`. Run one: `cd tests && npx vitest run unit/<file>`.
- Gate before each commit: `/tmp/claude-1000/mui/check.sh <task base sha>` prints `CHECK OK` (lint of changed files plus `no-undef`, and the full suite against the recorded baseline).
- Do not start servers, run `next build`, push, or touch the main checkout. Conventional Commits, ending with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- Pressing Enable on Tailscale a second time after a security error: must still be blocked (Task 3).
- A partly failed provider toggle: only the failed connections return to their old state (Task 2).
- Typing quickly in the Translator: a slow answer for old text must not replace the newer one (Task 6).
- A price left blank versus typed as `0`: blank is not sent, `0` is sent (Task 10).
- An API key or model containing `'` in the copied curl command: the shell must receive it unchanged (Task 3).

---

### Task 1: Shell and shared primitives (S1)

**Files:**
- Create: `src/shared/hooks/useDialogFocus.js`
- Modify: `src/shared/components/Modal.js`, `Drawer.js`, `Header.js`, `layouts/DashboardLayout.js` (all under `src/shared/components/`)

**Interfaces:**
- Produces: `useDialogFocus(isOpen, onClose) -> { dialogRef, handleKeyDown }`; `ConfirmModal` renders `\n` in `message`. `getPageInfo` in `Header.js` knows `/dashboard/cli-tools/[toolId]`.

- [ ] **Step 1: Extract the dialog hook.** Move `getFocusableElements`, the open/close effect (focus, body overflow, focus return) and the Escape/Tab `handleKeyDown` from `Modal.js` into `useDialogFocus`. `Modal` uses it with no behaviour change. One addition: `handleKeyDown` returns immediately when `event.defaultPrevented`, so an editor that already handled Tab or Escape keeps it.
- [ ] **Step 2: Drawer.** Use the hook; remove its own overflow effect and document-level Escape listener. The panel gets `ref`, `role="dialog"`, `aria-modal="true"`, `tabIndex={-1}`, `onKeyDown`, and `aria-labelledby` pointing at the title (`aria-label="Dialog"` without a title), same as `Modal`. Check both users: `RequestDetailsTab.js` and `SkillEditorDrawer.js`; the latter's unsaved-changes confirmation must still open on Escape, and a `ConfirmModal` opened from the drawer must close alone on Escape.
- [ ] **Step 3: ConfirmModal.** Add `whitespace-pre-line` to the message paragraph.
- [ ] **Step 4: Toasts** in `DashboardLayout.js`. Container starts below the header (`top-20`). Each toast has `role="alert"` when `type === "error"`, otherwise `role="status"`. The icon span is `aria-hidden`.
- [ ] **Step 5: Header.** Remove `key={pathname}`. In `Header.js` the health effect depends on `[pathname]` and never resets the state to `null`; put `key={pathname}` on the profile `<details>` so it still closes on navigation.
- [ ] **Step 6: Mobile sidebar.** While `sidebarOpen`: Escape closes it, focus moves to its first link on open and returns to the element that opened it on close. The desktop sidebar is untouched. Selecting a link still closes it.
- [ ] **Step 7: Skip link.** First focusable element in the layout: `<a href="#main-content">Skip to content</a>`, `sr-only` until focused, then visible above the header. The scrolling content `div` gets `id="main-content"` and `tabIndex={-1}`.
- [ ] **Step 8: Breadcrumb.** In `getPageInfo`, match `/\/cli-tools\/([^/]+)$/`; when the id exists in the CLI tool constants (find where `ToolDetailClient.js` gets its tool), return title `tool.name` and breadcrumbs `[{ label: "CLI Tools", href: "/dashboard/cli-tools" }, { label: tool.name }]`. Unknown ids fall through to the current result. Confirm the header renders breadcrumb items without `image`.
- [ ] **Step 9:** Run the gate; commit `fix(dashboard): accessible toasts, drawer and mobile nav, stable header`.

---

### Task 2: Native dialogs and provider toggle (S2, S3)

**Files:**
- Create: `src/app/(dashboard)/dashboard/providers/toggleConnections.js`
- Modify, under `src/app/(dashboard)/dashboard/`: `providers/page.js`, `providers/[id]/page.js`, `providers/[id]/CompatibleModelsSection.js`, `providers/[id]/PassthroughModelsSection.js`, `media-providers/combo/[id]/page.js`, `media-providers/[kind]/page.js`, `media-providers/[kind]/[id]/page.js`, `media-providers/web/page.js`
- Test: `tests/unit/provider-toggle-rollback.test.js`

(`translator`, `combos` and `PricingModal` are handled in Tasks 6, 4 and 10.)

**Interfaces:**
- Produces: `restoreFailed(connections, previous, failedIds) -> connections` where `previous` is the list before the toggle and `failedIds` an array of connection ids. Returns a new array; each failed id gets its `isActive` from `previous`; every other entry is returned as is, including entries missing from `previous`.

- [ ] **Step 1: Failing test**

```js
import { restoreFailed } from "@/app/(dashboard)/dashboard/providers/toggleConnections.js";

const previous = [{ id: "a", isActive: true }, { id: "b", isActive: false }, { id: "c", isActive: true }];
const optimistic = previous.map((c) => ({ ...c, isActive: false }));

it("restores only the failed connections to their own previous state", () => {
  expect(restoreFailed(optimistic, previous, ["a"]).map((c) => c.isActive)).toEqual([true, false, false]);
});
it("keeps newer data and connections added meanwhile", () => {
  const now = [{ id: "a", isActive: false, name: "new" }, { id: "z", isActive: true }];
  expect(restoreFailed(now, previous, ["a"])).toEqual([{ id: "a", isActive: true, name: "new" }, { id: "z", isActive: true }]);
});
```

- [ ] **Step 2:** Run it, expect failure on the missing module. Implement `restoreFailed`. Run again, expect pass.
- [ ] **Step 3: `handleToggleProvider`** in `providers/page.js`: a request failed when it rejected or `!res.ok`. After all settle, apply `restoreFailed` with a functional state update and, if any failed, `notify.error("Could not update N of M connections")`.
- [ ] **Step 4: Replace every `alert()`** in the listed files with the notification store: failures → `error`, "please add / nothing returned / already exists / none available" → `warning`, "Successfully added" → `success`. Same text. In `CompatibleModelsSection`/`PassthroughModelsSection` the "Model already exists for this provider." message belongs to the open add-model field: show it as that input's `error`, cleared on change; if the field is not an `Input` with `error` support, use a toast.
- [ ] **Step 5: Replace `confirm()`** in `media-providers/combo/[id]/page.js` and `media-providers/[kind]/[id]/page.js` with `ConfirmModal` (`title`, same message, `confirmText="Delete"`, `loading` while deleting). A failed delete closes nothing silently: it shows an error toast.
- [ ] **Step 6: Media combo creation** (`[kind]/page.js`, `web/page.js`): see how `ComboFormModal` reports a failed `onSave`; if it has no error prop, use a toast and keep the modal open.
- [ ] **Step 7:** `grep -rnE "\b(alert|confirm)\(" src --include=*.js` lists only `translator/page.js`, `combos/page.js`, `PricingModal.js`. Run the gate; commit `fix(providers): replace native dialogs and roll back failed toggles`.

---

### Task 3: Endpoint & Key (S4)

**Files:**
- Create in `src/app/(dashboard)/dashboard/endpoint/`: `exposure.js`, `quickStart.js`, `components/QuickStartCard.js`
- Modify there: `EndpointPageClient.js`, `components/EndpointRow.js`
- Test: `tests/unit/endpoint-exposure-quickstart.test.js`

**Interfaces:**
- `getExposureBlocker({ requireLogin, hasPassword, requireApiKey }) -> string | null`
- `buildQuickStart({ url, apiKey, model }) -> string`
- `<QuickStartCard url keys maskKey copied onCopy />`; `EndpointRow` gains optional `action` (node) shown instead of the "not available yet" text's right side.

- [ ] **Step 1: Failing tests**

```js
it("blocks exposure until login, password and API key are all in place", () => {
  const ok = { requireLogin: true, hasPassword: true, requireApiKey: true };
  expect(getExposureBlocker(ok)).toBeNull();
  expect(getExposureBlocker({ ...ok, requireLogin: false })).toMatch(/login/i);
  expect(getExposureBlocker({ ...ok, hasPassword: false })).toMatch(/password/i);
  expect(getExposureBlocker({ ...ok, requireApiKey: false })).toMatch(/Require API key/);
});
it("builds a command the shell reads back unchanged", () => {
  const args = { url: "http://h/v1", apiKey: "sk-a'b$(id)`x`", model: "combo'1" };
  const printed = execFileSync("sh", ["-c", `curl() { printf '%s\\n' "$@"; }\n${buildQuickStart(args)}`], { encoding: "utf8" });
  expect(printed).toContain(`Authorization: Bearer ${args.apiKey}`);
  expect(printed).toContain("http://h/v1/chat/completions");
  const body = printed.slice(printed.indexOf("{"));
  expect(JSON.parse(body).model).toBe(args.model);
});
it("uses placeholders when nothing is selected", () => {
  const text = buildQuickStart({ url: "http://h/v1" });
  expect(text).toContain("YOUR_API_KEY");
  expect(text).toContain("YOUR_MODEL");
});
```

- [ ] **Step 2:** Run, expect failure. Implement both modules. Every value goes inside single quotes with `'` written as `'\''`; the body is JSON. Reuse the existing `unsafeReason` texts for the login and password messages and the existing tunnel text for the API key message, without their "Security required: " prefix. Run, expect pass.
- [ ] **Step 3: One gate.** Add `requestEnableTunnel()` and `requestEnableTailscale()`: each calls `getExposureBlocker`, sets its own error status `Security required: …` and returns when blocked, otherwise continues to `setShowEnableTunnelModal(true)` / `handleOpenTsModal()`. **Every** Enable button for either service uses them, including the Tailscale button rendered in the `tsStatus?.type === "error"` branch, which today skips the check. Search for all other callers of `handleOpenTsModal`, `handleConnectTailscale` and `setShowEnableTunnelModal(true)`; retry or reconnect paths a user can click go through the gate too.
- [ ] **Step 4: Enable in place.** When the selected mode has no URL, `EndpointRow` shows `"<label> is not enabled."` plus an Enable button calling the matching request function. While that service is enabled, loading, connecting or checking, show the current "URL is not available yet." text without a button.
- [ ] **Step 5: `QuickStartCard`.** Replaces the inline quick start block. Two `Select`s: API key (active keys, by name, first one preselected, placeholder option when none) and model. Models come from `GET /api/combos` (combo `name`); a failed or empty response leaves `YOUR_MODEL`. The visible code is built with `maskKey(key)`; Copy uses the same builder with the real key. Keep the existing "Select an available URL" empty text and the existing copy feedback.
- [ ] **Step 6:** After auto-creating the default key succeeds, `notify.info('Created an API key named "Default Key"')`, once.
- [ ] **Step 7:** Run the gate (`unit/api-key-visibility-guidance.test.js` reads this page's source; one failure there is baseline, do not add another). Commit `fix(endpoint): require login and API key before exposing the gateway`.

---

### Task 4: Combo (S5)

**Files:** Modify `src/app/(dashboard)/dashboard/combos/page.js`, `ComboRow.js`.

- [ ] **Step 1: Labels.** In `ComboRow.js` and the create modal in `page.js`: `label="Name"` → `label="Display name"`; `label="Alias"` keeps its label and gets `hint="Model name clients send"`. `Input` shows `error` instead of `hint` when both exist; keep the create modal's "Only letters, numbers…" help readable.
- [ ] **Step 2: Create errors.** `handleCreate` throws or returns the message; the create modal shows it in an element with `role="alert"` above its footer, stays open with its values, and clears it on the next submit. Network failures show "Failed to create combo". Submit is disabled while saving.
- [ ] **Step 3: Delete.** `!res.ok` or a thrown error → `notify.error("Failed to delete combo")`; the dialog closes on success only. After success move focus to the "Filter combos or models" input. `Modal` returns focus to its opener on close if still connected, so set the focus after the dialog has closed.
- [ ] **Step 4:** `unit/combo-row-validation.test.js` and `unit/combos-rework.test.js` pass. Run the gate; commit `fix(combos): clearer names and errors that stay in the form`.

---

### Task 5: Proxy Pools (S6)

**Files:**
- Create in `src/app/(dashboard)/dashboard/proxy-pools/`: `proxyLine.js`, `relayPlatforms.js`, `RelayDeployModal.js`
- Modify: `page.js` there
- Test: `tests/unit/proxy-line.test.js`

**Interfaces:**
- `parseProxyLine(line) -> { proxyUrl, name } | null` (moved unchanged)
- `parseProxyList(text) -> { entries: [{ proxyUrl, name, lineNumber }], errors: string[] }`; `lineNumber` is the line's real position in the pasted text, counting blank lines; errors read `Line N: <reason>` and never contain the line's content.
- `resolveProxyUrl(input) -> string`: with `://` returns the trimmed input after checking it parses; otherwise returns `parseProxyLine(input).proxyUrl`; throws on invalid input.

- [ ] **Step 1: Failing tests**

```js
it("reports real line numbers and never echoes credentials", () => {
  const { entries, errors } = parseProxyList("http://a:1\n\nbad:secret\nh:80:u:p@ss");
  expect(entries.map((e) => e.lineNumber)).toEqual([1, 4]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/^Line 3: /);
  expect(errors[0]).not.toContain("secret");
});
it("keeps a full URL as typed and converts host:port:user:pass", () => {
  expect(resolveProxyUrl(" socks5://h:1080 ")).toBe("socks5://h:1080");
  expect(new URL(resolveProxyUrl("h:80:u:p@ss")).password).toBe("p%40ss");
  expect(() => resolveProxyUrl("h:80")).toThrow();
  expect(() => resolveProxyUrl("http://")).toThrow();
});
```

- [ ] **Step 2:** Run, expect failure; implement; run, expect pass.
- [ ] **Step 3: Batch import.** Use `parseProxyList`. Errors render in a `role="alert"` list under the textarea (scrolls when long), linked by `aria-describedby`; cleared when the text changes or the modal closes. No toast for them. Nothing is imported while errors exist, as today.
- [ ] **Step 4: Create/edit form.** On save, when creating or when the URL differs from the stored one, use `resolveProxyUrl`; on throw show "Enter a full proxy URL or host:port:user:pass" as the input's `error`, cleared on change. An unchanged URL is sent as is. `catch` in save shows `notify.error("Failed to save proxy pool")`.
- [ ] **Step 5: Relay modals.** `relayPlatforms.js` holds one entry per platform: title, description, info list, step texts and links, fields (`key`, label, type, placeholder, hint, required), initial form, deploy endpoint. `RelayDeployModal({ platform, isOpen, onClose, onDeployed })` renders it, owns the form state and submits. One `deployPlatform` state in `page.js` replaces the four `show*Modal` flags, four forms and four handlers. Before editing, list for each platform its endpoint, payload keys, defaults, required fields and all visible copy; after, check each against the list and put the table in the report. Token fields stay `type="password"` if they are today, and the form is cleared on close. Network failure shows `notify.error("Deploy failed")`.
- [ ] **Step 6:** Health check stops issuing requests and setting state after unmount (`AbortController`, aborted requests are not counted as failed and never disable or delete a pool). The select-all checkbox has `aria-label="Select all proxy pools"` and `indeterminate` when some are selected.
- [ ] **Step 7:** Run the gate; commit `refactor(proxy-pools): one relay deploy modal and inline import errors`.

---

### Task 6: Translator (S7)

**Files:**
- Create: `src/app/(dashboard)/dashboard/translator/latestOnly.js`
- Modify: `src/app/(dashboard)/dashboard/translator/page.js`
- Test: `tests/unit/translator-latest-only.test.js`

**Interfaces:** `createLatestOnly(run, onResult, delayMs) -> { schedule(value), now(value) -> Promise, cancel() }`. `schedule` waits `delayMs` after the last call; `now` runs at once and drops anything pending. `onResult` is called only for the most recent request and never after `cancel()`. A rejected `run` is ignored.

- [ ] **Step 1: Failing tests** with `vi.useFakeTimers()`: three `schedule` calls inside 500ms make one `run` with the last value; when `run("old")` resolves after `run("new")`, `onResult` receives only the new result; `cancel()` stops both a pending timer and an in-flight result.
- [ ] **Step 2:** Run, expect failure; implement; run, expect pass.
- [ ] **Step 3: Detection.** `detectMeta` uses it: typing → `schedule` (500ms), Load → `now`. Text that does not parse as JSON sends no request. Cancel on unmount.
- [ ] **Step 4: Messages.** Every `alert()` becomes a toast (`warning` for "Missing provider or model…", `error` otherwise). Both save calls (`save()` and the one after Send) check `res.ok` and show `notify.error("Could not save <file>")` without blocking the step; a failed save after Send must not look like a failed send.
- [ ] **Step 5: Content state.** Track per step whether content came from Load or a translation step (`Loaded`) or was changed by typing or Format (`Edited`); empty is `Empty`. Show it as a `Badge` in each panel's footer beside the file name. Loading a value must not mark it edited: Monaco also fires `onChange` for programmatic value changes, so compare with the last loaded value.
- [ ] **Step 6:** `openNext` scrolls with `block: "start"` below the `lg` breakpoint and `block: "nearest"` from `lg` up.
- [ ] **Step 7:** Run the gate; commit `fix(translator): toasts, debounced detection and save errors`.

---

### Task 7: Usage (S8)

**Files:**
- Create: `src/shared/utils/usageFormat.js`
- Modify: `src/shared/components/UsageStats.js`; in `src/app/(dashboard)/dashboard/usage/`: `page.js`, `components/UsageChart.js`, `TopModelsChart.js`, `ProviderBarChart.js`, `OverviewCards.js`, `UsageTable.js`, `RequestLog.js`, `RequestDetailsTab.js`
- Test: `tests/unit/usage-format.test.js`

**Interfaces:** `fmtTokens(n)`, `fmtNumber(n)` (from `fmt`), `fmtCost(n, digits = 2)`.

- [ ] **Step 1: Failing test:** `fmtTokens`: `undefined→"0"`, `999→"999"`, `1500→"1.5K"`, `2500000→"2.5M"`; `fmtCost(1.23456)→"$1.23"`, `fmtCost(1.23456, 4)→"$1.2346"`, `fmtCost(undefined)→"$0.00"`.
- [ ] **Step 2:** Run, expect failure; implement from the existing copies; replace the copies (`UsageChart` keeps 4 digits). Displayed values do not change.
- [ ] **Step 3: Tabs.** Add `{ value: "logs", label: "Logs" }` between Overview and Details.
- [ ] **Step 4: Period.** `page.js` is the only caller of `UsageStats`, always with `hidePeriodSelector`: remove the selector, its `PERIODS`, the prop and any state only it used.
- [ ] **Step 5: Accessibility.** The chart container gets `role="img"` and an `aria-label` naming the metric and period, e.g. `Token usage, last 7D`. The auto-refresh switch in `RequestLog` becomes the shared `Toggle` with the label "Auto refresh (3s)".
- [ ] **Step 6: Details table.** The header row stays visible while scrolling rows: the scrolling region gets a max height (`max-h-[70dvh] overflow-auto`) and `thead` `sticky top-0` with an opaque background.
- [ ] **Step 7:** Run the gate (`unit/request-details-tab.test.js` has one baseline failure). Commit `feat(usage): logs tab, shared formats and labelled charts`.

---

### Task 8: Console Log (S9)

**Files:** Modify `src/app/(dashboard)/dashboard/console-log/ConsoleLogClient.js`.

- [ ] **Step 1: Stick to bottom.** Keep an `atBottom` flag from the log region's `scroll` event (within 32px of the end counts as bottom; initially true). New logs scroll to the end only when it is true. Changing the level or search filter goes to the end and sets it true. `overflow-anchor` or the trimmed buffer must not silently move the reader; if keeping the exact position while old lines are trimmed is not simple, note the limit with a `shortcut:` comment.
- [ ] **Step 2: Jump to latest.** When `atBottom` is false and there are lines, show a small `Button` (`icon="arrow_downward"`, "Jump to latest") over the lower right of the log region; it scrolls to the end and keeps keyboard focus in the region (the region is focusable).
- [ ] **Step 3: Connection state.** `onerror` sets "Reconnecting" when `es.readyState === EventSource.CONNECTING`, "Disconnected" when `CLOSED`. Initial state before the first `onopen` is "Connecting". Badge: success / warning / default.
- [ ] **Step 4: Rate label.** Read how the "Lines / min" number is computed; if it counts a rolling last 60 seconds, label it "Lines (last minute)"; if it is the current clock minute, "Lines (this minute)".
- [ ] **Step 5:** Run the gate; commit `fix(console-log): stop pulling the reader back to the bottom`.

---

### Task 9: Skills, CLI Tools, Settings (S10)

**Files:** Modify under `src/app/(dashboard)/dashboard/`: `skills/components/LibraryTab.js`, `skills/[name]/SkillDetailClient.js`, `skills/SkillsPageClient.js`, `cli-tools/components/ToolSummaryCard.js`, `cli-tools/CLIToolsPageClient.js` (only if it must pass a scan state), `profile/page.js`.
Create `src/app/(dashboard)/dashboard/cli-tools/toolStatus.js`. Test: `tests/unit/cli-tool-status.test.js`.

**Interfaces:** `getToolStatus(status, tool) -> { label, variant, primary }`, moved from `ToolSummaryCard.getStatus`.

- [ ] **Step 1: Crash in New skill.** `LibraryTab.js:55`: drop the `(renaming && name.trim() === skill.name)` clause; those names do not exist here.
- [ ] **Step 2: Crash after renaming.** `SkillDetailClient.js:193`: `SkillRenameForm` uses `router` from another component's scope. Call `useRouter()` inside it, and go to the page URL with `skillPage(trimmed)` from `../skillsClient` (`skillEndpoint` is the API path).
- [ ] **Step 3: One heading.** In `SkillDetailClient.js` remove the second back link, `h1` and `AgentBadge` block inside the "Skill content" section; keep the description.
- [ ] **Step 4: Library path.** In `SkillsPageClient.js` the path is one truncated line with the full path in `title`, plus an icon button "Copy library path" using `useCopyToClipboard`.
- [ ] **Step 5: Failing test, then `getToolStatus`:** no status → `{ label: "Not scanned", variant: "neutral", primary: false }`; `{ error }` → "Unknown", not primary; `installed: false` → "Not detected locally", not primary; `installed` without `hasMomana` → "Not configured", `warning`, primary; `hasMomana` → "Connected", `success`, primary; `configType: "guide"` → "Guide", not primary. First check what the page stores for a tool never scanned versus one whose scan failed; if a failed scan is stored as no status, store `{ error: true }` for it.
- [ ] **Step 6: Card button.** `primary` decides `Button` `variant` and the `Link`'s classes (secondary look copied from `Button`). Text and destination unchanged.
- [ ] **Step 7: Password form** in `profile/page.js`: use `Input`'s `label` instead of the loose `<label>`s; `autoComplete="current-password"` for the current one, `"new-password"` for the other two. `passStatus` and `dbStatus` messages get `role="alert"` for errors and `role="status"` otherwise.
- [ ] **Step 8:** `npx eslint src --rule '{"no-undef":"error"}'` reports no `no-undef`. Run the gate; commit `fix(skills): stop crashes in the new and rename forms`.

---

### Task 10: Pricing overrides page (S11)

**Files:**
- Create: `src/app/(dashboard)/dashboard/settings/pricing/page.js`, `pricingDraft.js` and `PricingOverrideModal.js` beside it
- Delete: `src/app/dashboard/settings/pricing/page.js` (and the empty folders), `src/shared/components/PricingModal.js`
- Modify: `src/shared/components/Sidebar.js`, `src/shared/components/Header.js`
- Test: `tests/unit/pricing-draft.test.js`

**Interfaces:**
- `PRICING_FIELDS = ["input", "output", "cached", "reasoning", "cache_creation"]`
- `toDraft(pricing) -> { [field]: string }`: missing value → `""`, `0` → `"0"`.
- `parseDraft(draft) -> { pricing, errors }`: `errors` maps field to message. `input` and `output` are required. Blank optional fields are left out. Negative, `NaN` or partial numbers (`"1abc"`) are errors.
- API as it is today: `GET /api/pricing` returns `{ [provider]: { [model]: pricing } }`; `PATCH` takes the same shape and merges per model; `DELETE ?provider=&model=` removes one, `DELETE` with no query removes all.

- [ ] **Step 1: Failing tests**

```js
it("keeps blank and zero apart", () => {
  expect(toDraft({ input: 0, output: 2.5 })).toEqual({ input: "0", output: "2.5", cached: "", reasoning: "", cache_creation: "" });
  expect(parseDraft({ input: "0", output: "2.5", cached: "", reasoning: "0", cache_creation: "" }))
    .toEqual({ pricing: { input: 0, output: 2.5, reasoning: 0 }, errors: {} });
});
it("rejects missing, negative and partial numbers", () => {
  expect(Object.keys(parseDraft({ input: "", output: "-1", cached: "1abc", reasoning: "", cache_creation: "" }).errors).sort())
    .toEqual(["cached", "input", "output"]);
});
```

- [ ] **Step 2:** Run, expect failure; implement; run, expect pass.
- [ ] **Step 3: Page.** `PageHeader` "Pricing", subtitle "Override the per-model rates used for cost estimates", action "Add override". One table: Provider, Model, the five rates in $ per 1M tokens (missing shown as "Default" when the resolved cost uses a fallback, otherwise "—"; read `calculateCostFromTokens` in `open-sse/providers/pricing.js` for which applies), and Edit / Remove actions. Provider names come from `AI_PROVIDERS`, custom node names from `/api/provider-nodes`, else the raw id. Empty state: "No overrides. Built-in rates apply." with an Add button. Loading, and load failure with Retry. The table scrolls inside its own container.
- [ ] **Step 4: Modal.** Add and edit share it. Provider `Select` holds raw ids: the union of `/api/usage/providers` (`{ providers: [{ id, name }] }`) and the `provider` of `/api/providers` connections. Usage records are priced by the raw provider id and raw model name, so send exactly those. Model is an `Input` with a `datalist` of `rawModel` values from `/api/usage/stats?period=30d` `byModel`; both lists are optional helpers and their failure does not block the form. When provider and model are set on a new override and the rates are untouched, prefill from `getPricingForModel(provider, model)` in `open-sse/providers/pricing.js`. Rates are text inputs with `inputMode="decimal"`. When editing, provider and model are fixed. Adding a pair that already exists shows an error on the model field rather than overwriting.
- [ ] **Step 5: Save and remove.** Save sends `PATCH` with only `{ [provider]: { [model]: pricing } }`. Remove and "Remove all" go through `ConfirmModal`. The page reloads from `GET` after each. Failures show the server's `error` in the open dialog or as a toast.
- [ ] **Step 6: Navigation.** Sidebar system group: `{ href: "/dashboard/settings/pricing", label: "Pricing", icon: "payments" }` between Proxy Pools and Settings. `getPageInfo` returns "Pricing" for that path. Check that no earlier `includes()` match catches it.
- [ ] **Step 7:** Delete the old files. `grep -rnE "\b(alert|confirm)\(|PricingModal" src --include=*.js` prints nothing. Run the gate; commit `feat(pricing): manage price overrides inside the dashboard`.

---

## After the last task (controller)

- Whole-branch review by a fresh reviewer, one fix wave.
- `npm run build`, then a browser pass on a throwaway `DATA_DIR`: every screen loads without console errors in light and dark, at 1280px and 390px; toast position; drawer and mobile sidebar focus; Tailscale and Tunnel Enable blocked twice in a row; New skill and rename; add, edit and remove a price override.
- `CHANGELOG.md` entry. No merge and no push without the user's word.
