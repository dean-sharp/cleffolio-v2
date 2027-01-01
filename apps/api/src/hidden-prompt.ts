import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/** Asks questions in a terminal without showing what is typed. Close it, or the process won't end. */
export function openHiddenPrompt(input: NodeJS.ReadableStream, output: NodeJS.WritableStream) {
  // `readline` shows what is typed by writing it to its output.
  const nowhere = new Writable({
    write: (_chunk, _encoding, done) => {
      done();
    },
  });
  // From here on the terminal doesn't show it either, so this has to come before the first question.
  const lines = createInterface({ input, output: nowhere, terminal: true, historySize: 0 });
  // On Ctrl+Z, `readline` would make the terminal show what is typed again. Listening prevents that.
  lines.on('SIGTSTP', () => undefined);
  const closed = new Promise<undefined>((resolve) => {
    lines.once('close', () => {
      resolve(undefined);
    });
  });
  return {
    /** Gives undefined if the person stops with Ctrl+C or Ctrl+D. */
    async ask(question: string): Promise<string | undefined> {
      output.write(question);
      const answer = new Promise<string>((resolve) => {
        lines.question('', resolve);
      });
      const text = await Promise.race([answer, closed]);
      output.write('\n');
      return text;
    },
    close: () => {
      lines.close();
    },
  };
}
