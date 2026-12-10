/**
 * Enough of shell syntax to find the commands a script runs: the words of each
 * simple command, with quotes removed, and with comments and heredoc bodies
 * left out. Text inside quotes is never a command. Backquotes and `$(…)` are
 * not looked inside.
 */
export function simpleCommands(script: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = '';
  let started = false;
  const heredocs: { delimiter: string; indented: boolean }[] = [];
  let awaitingDelimiter: boolean | undefined;

  const endWord = () => {
    if (!started) return;
    if (awaitingDelimiter !== undefined) {
      heredocs.push({ delimiter: word, indented: awaitingDelimiter });
      awaitingDelimiter = undefined;
    } else if (word === '<<' || word === '<<-') {
      awaitingDelimiter = word === '<<-';
    } else if (word.startsWith('<<') && !word.startsWith('<<<')) {
      const indented = word.startsWith('<<-');
      heredocs.push({ delimiter: word.slice(indented ? 3 : 2), indented });
    } else {
      words.push(word);
    }
    word = '';
    started = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };

  let i = 0;
  while (i < script.length) {
    const char = script[i]!;
    if (char === "'" || char === '"') {
      const close = closingQuote(script, i);
      word += unquote(script.slice(i + 1, close), char);
      started = true;
      i = close + 1;
    } else if (char === '\\') {
      // A backslash keeps the next character literal; before a newline it joins the lines.
      if (script[i + 1] !== '\n') {
        word += script[i + 1] ?? '';
        started = true;
      }
      i += 2;
    } else if (char === '#' && !started) {
      while (i < script.length && script[i] !== '\n') i += 1;
    } else if (char === '\n') {
      endCommand();
      i += 1;
      // Heredoc bodies start on the next line and are text, not commands.
      for (const { delimiter, indented } of heredocs.splice(0)) {
        while (i < script.length) {
          const end = script.indexOf('\n', i);
          const line = script.slice(i, end === -1 ? script.length : end);
          i = end === -1 ? script.length : end + 1;
          if ((indented ? line.replace(/^\t+/, '') : line) === delimiter) break;
        }
      }
    } else if (/\s/.test(char)) {
      endWord();
      i += 1;
    } else if (isOperator(script, i, word)) {
      endCommand();
      i += script.startsWith('&&', i) || script.startsWith('||', i) ? 2 : 1;
    } else {
      word += char;
      started = true;
      i += 1;
    }
  }
  endCommand();
  return commands;
}

function isOperator(script: string, i: number, word: string): boolean {
  const char = script[i]!;
  if (char === ';' || char === '|' || char === '(' || char === ')') return true;
  // `&` joins a redirection such as `2>&1` or `&>`; on its own it ends a command.
  return char === '&' && !word.endsWith('>') && script[i + 1] !== '>';
}

/** The index of the quote that closes the one at `open`, or the end of the script. */
function closingQuote(script: string, open: number): number {
  const quote = script[open];
  for (let i = open + 1; i < script.length; i += 1) {
    if (quote === '"' && script[i] === '\\') i += 1;
    else if (script[i] === quote) return i;
  }
  return script.length;
}

function unquote(text: string, quote: string): string {
  return quote === '"' ? text.replace(/\\(["\\$`])/g, '$1') : text;
}
