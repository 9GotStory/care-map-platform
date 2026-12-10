/** The JSON a Claude Code hook prints to steer the session. */
export function hookOutput(
  event: 'PreToolUse' | 'SessionStart',
  fields: Record<string, string>,
): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, ...fields } });
}

/** All of stdin, as Claude Code hands a hook its input. */
export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
