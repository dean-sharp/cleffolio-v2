/** The "Title types" table in CONTRIBUTING.md. Change that first, then this. */
export const titleTypes = [
  'feat',
  'fix',
  'docs',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
] as const;

// <type>(<optional scope>)<optional !>: <what changed> (<issue-id>)
const titleFormat = new RegExp(
  String.raw`^(?:${titleTypes.join('|')})(?:\([^()\s]+\))?!?: \S.* \([A-Z]+-\d+\)$`,
);

export function isValidTitle(title: string): boolean {
  return titleFormat.test(title);
}

if (import.meta.main) {
  const title = process.env.PR_TITLE ?? '';
  if (!isValidTitle(title)) {
    console.error(
      `The pull request title ${JSON.stringify(title)} doesn't follow the format in CONTRIBUTING.md:\n` +
        `  <type>: <what changed> (<issue-id>)\n` +
        `  for example: feat: add tag filter to the library (DEV-42)\n` +
        `Types: ${titleTypes.join(', ')}. Edit the title and this check runs again.`,
    );
    process.exitCode = 1;
  }
}
