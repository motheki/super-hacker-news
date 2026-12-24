export interface CodeBlock {
  readonly code: string;
  /** Wrap long quotes while keeping structured blocks scrollable. */
  readonly wrap: boolean;
}

/** Indented quotes are common on Hacker News and read better wrapped on phones. */
function isProse(lines: readonly string[]) {
  if (!lines.some((line) => line.length > 40)) return false;
  // Preserve indentation and column alignment in code, logs, and tables.
  if (lines.some((line) => /^\s{2}|\t|\S {3,}\S/u.test(line))) return false;
  // A long command can be mostly words too. Look for a sentence ending.
  const text = lines.join(" ");
  if (!/\p{L}[.!?]["'”’]?(?:\s|$)/u.test(text)) return false;
  const wordy = text.match(/[\p{L}\s]/gu)?.length ?? 0;
  return wordy / text.length >= 0.85;
}

/** Strip the common Hacker News indent without changing tabs or spacing within the block. */
export function describeCode(source: string): CodeBlock {
  const lines = source.split(/\r?\n/u);
  const filled = (line: string) => line.trim() !== "";
  const first = lines.findIndex(filled);
  if (first === -1) return { code: "", wrap: false };

  const block = lines.slice(first, lines.findLastIndex(filled) + 1);
  let indent = Number.POSITIVE_INFINITY;
  for (const line of block) {
    if (filled(line)) indent = Math.min(indent, line.search(/\S/u));
  }
  const dedented = block.map((line) => line.slice(indent));
  return { code: dedented.join("\n"), wrap: isProse(dedented.filter(filled)) };
}
