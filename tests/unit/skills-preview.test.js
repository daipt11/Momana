import { expect, it } from "vitest";
import { renderSkillMarkdown } from "@/app/(dashboard)/dashboard/skills/skillMarkdown.js";

it("renders Markdown formatting while keeping skill HTML and external images inert", () => {
  const html = renderSkillMarkdown("# Preview\n\n**Bold** <details>Raw</details>\n\n![diagram](https://example.com/image.png)\n\n[notes](./notes.md)");
  expect(html).toContain("<h1>Preview</h1>");
  expect(html).toContain("<strong>Bold</strong>");
  expect(html).toContain("&lt;details&gt;");
  expect(html).not.toMatch(/<details|<img|href=/);
  expect(html).toContain("diagram");
  expect(html).toContain("notes");
});
