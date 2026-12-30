/** Runs once before all tests. In a test file, some of Vitest's reporters would hide the message. */
export default function setup(): void {
  if (process.env.TEST_DATABASE_URL) return;
  const how =
    'Set TEST_DATABASE_URL to a PostgreSQL server to run them. See packages/db/README.md.';
  if (process.env.CI) throw new Error(`The PostgreSQL tests can't be skipped in CI. ${how}`);
  console.warn(`SKIPPED: the PostgreSQL tests. ${how}`);
}
