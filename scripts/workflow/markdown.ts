/**
 * The text under a Markdown heading, up to the next heading of the same or a
 * higher level. Lines inside fenced code blocks are text, never headings.
 */
export function section(markdown: string, heading: string): string | undefined {
  const depth = headingDepth(heading);
  const lines = markdown.split('\n');
  let fence: string | undefined;
  let start: number | undefined;
  for (const [i, line] of lines.entries()) {
    const marker = /^\s*(```|~~~)/.exec(line)?.[1];
    if (marker && (fence === undefined || fence === marker)) {
      fence = fence === undefined ? marker : undefined;
      continue;
    }
    if (fence) continue;
    const lineDepth = headingDepth(line);
    if (start === undefined) {
      if (line.trim() === heading) start = i + 1;
    } else if (lineDepth > 0 && lineDepth <= depth) {
      return lines.slice(start, i).join('\n');
    }
  }
  return start === undefined ? undefined : lines.slice(start).join('\n');
}

/** How many `#` open a heading line; 0 for any other line. */
function headingDepth(line: string): number {
  const hashes = /^(#{1,6}) /.exec(line);
  return hashes ? hashes[1]!.length : 0;
}
