import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Runs as its own CommonJS script; `scenario` is prepended because the child environment is filtered.
const SCRIPT = String.raw`
const fs = require("fs");
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log((scenario.version ?? "2.1.358") + " (Claude Code)");
  process.exit(0);
}
const files = {};
for (const arg of args) {
  try { files[arg] = fs.readFileSync(arg, "utf8"); } catch {}
}
const record = { pid: process.pid, argv: args, env: process.env, files, stdin: "" };
if (scenario.spawnChild) {
  const child = require("child_process").spawn("sleep", ["60"], { stdio: "ignore" });
  child.unref();
  record.childPid = child.pid;
}
const file = __dirname + "/call-" + String(process.hrtime.bigint()).padStart(20, "0") + "-" + process.pid;
function save() {
  fs.writeFileSync(file + ".tmp", JSON.stringify(record));
  fs.renameSync(file + ".tmp", file + ".json");
}
save();
const write = (data) => new Promise((resolve) => process.stdout.write(data, resolve));
async function emit(lines) {
  const out = Buffer.from(lines.map((line) => JSON.stringify(line) + "\n").join(""));
  let start = 0;
  if (scenario.splitUtf8) {
    for (let i = 1; i < out.length; i++) {
      // cut right after the lead byte of a multi-byte character
      if (out[i - 1] >= 0xc0) {
        await write(out.subarray(start, i));
        await new Promise((resolve) => setTimeout(resolve, 5));
        start = i;
      }
    }
  }
  await write(out.subarray(start));
}
let answered = false;
let ended = false;
const exit = () => process.stderr.write(scenario.stderr ?? "", () => process.exit(scenario.exitCode ?? 0));
async function answer() {
  if (answered) return;
  answered = true;
  if (scenario.delayMs) await new Promise((resolve) => setTimeout(resolve, scenario.delayMs));
  if (scenario.control && record.stdin.includes('"control_request"')) {
    await emit([{ type: "control_response", response: { subtype: "success", request_id: "1", response: scenario.control } }]);
  } else {
    await emit(scenario.lines ?? []);
  }
  if (scenario.hang) return setInterval(() => {}, 1000);
  if (ended) return exit();
  process.stdin.on("end", exit);
  setTimeout(exit, 200);
}
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  record.stdin += chunk;
  save();
  if (record.stdin.includes("\n")) answer();
});
process.stdin.on("end", () => {
  ended = true;
  answer();
});
`;

export function makeFakeClaude(scenario = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-claude-"));
  const bin = path.join(dir, "claude");
  fs.writeFileSync(bin, `#!${process.execPath}\nconst scenario = ${JSON.stringify(scenario)};\n${SCRIPT}`, { mode: 0o755 });
  return {
    bin,
    calls: () => fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort()
      .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"))),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
