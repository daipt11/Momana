export function parseFrontmatter(text) {
  const block = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(text);
  const result = { name: null, description: null, body: block ? text.slice(block[0].length) : text };
  if (!block?.[1]) return result;
  for (const line of block[1].split(/\r?\n/)) {
    const field = /^(name|description):[ \t]*(.*)$/.exec(line);
    if (!field) continue;
    const [, key, scalar] = field;
    const value = scalar.trim();
    if (!value || /^[>|][+-]?\d?$/.test(value)) continue;
    if (value.startsWith('"') && value.endsWith('"')) {
      try {
        result[key] = JSON.parse(value);
      } catch {
        result[key] = value.slice(1, -1);
      }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      result[key] = value.slice(1, -1).replaceAll("''", "'");
    } else if (!/^['"]/.test(value)) {
      result[key] = value;
    }
  }
  return result;
}

export function scaffoldSkillMd({ name, description = "" }) {
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${name}\n\n`;
}
