import { codeOf } from '../api.ts';
import { Notice } from '../components/Notice.tsx';

/** What to tell someone when getting in doesn't work. */
const problems = {
  unreachable: {
    title: 'Cleffolio can’t be reached',
    text: 'Check that this device is on the right network and that the server is running, then try again.',
  },
  wrong_credentials: {
    title: 'The username or password is wrong',
    text: 'Check both and try again.',
  },
  too_many_attempts: {
    title: 'Too many failed attempts',
    text: 'Wait 15 minutes, then try again.',
  },
  temporary_password_expired: {
    title: 'Your temporary password has expired',
    text: 'Ask your admin for a new one.',
  },
  other: {
    title: 'Something went wrong',
    text: 'Try again. If it keeps happening, tell whoever looks after Cleffolio.',
  },
} as const;

export type Problem = keyof typeof problems;

export function problemOf(response: { data?: unknown }): Problem {
  const code = codeOf(response);
  return code !== undefined && Object.hasOwn(problems, code) ? (code as Problem) : 'other';
}

export const describeProblem = (problem: Problem) => problems[problem];

export function ProblemNotice({ problem }: { problem: Problem }) {
  const { title, text } = problems[problem];
  return (
    <Notice tone="attention" title={title}>
      {text}
    </Notice>
  );
}
