/**
 * Markdown task-list lines, the part the Markdown preview needs.
 *
 * The host renders task checkboxes `disabled`, so the preview turns them back
 * into controls and writes the flipped `[ ]`/`[x]` into the buffer. The line
 * arithmetic lives here so it can be tested without the host.
 */

/**
 * `- [ ]`, `* [x]`, `+ [X]`, `1. [ ]`, `2) [x]`, with any indentation.
 * The trailing whitespace is required by the same rule the host's renderer
 * uses, so a line without it is not counted and the boxes stay aligned.
 */
const TASK_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](?=\s)/;

/** Whether one line is a task-list item. */
export function isTaskLine(line: string): boolean {
  return TASK_LINE.test(line);
}

/** Zero-based line numbers of the task items, in document order. */
export function taskLineNumbers(text: string): number[] {
  const rows: number[] = [];
  text.split("\n").forEach((line, index) => {
    if (TASK_LINE.test(line)) rows.push(index);
  });
  return rows;
}

/** Flips `[ ]` ↔ `[x]` on that line. Returns the text unchanged otherwise. */
export function toggleTaskAt(text: string, lineIndex: number): string {
  const lines = text.split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return text;
  const match = TASK_LINE.exec(line);
  if (!match) return text;
  const checked = match[2] !== " ";
  lines[lineIndex] = line.replace(
    TASK_LINE,
    (_all, prefix: string) => `${prefix}[${checked ? " " : "x"}]`,
  );
  return lines.join("\n");
}
