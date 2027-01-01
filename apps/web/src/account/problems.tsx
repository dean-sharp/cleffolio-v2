import type { ProviderSignInProblem } from '@cleffolio/contracts';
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
  provider_cancelled: {
    title: 'Signing in was cancelled',
    text: 'The sign-in provider didn’t let you in, or you stopped. Try again when you’re ready.',
  },
  provider_unreachable: {
    title: 'The sign-in provider can’t be reached',
    text: 'Try again in a few minutes. If it keeps happening, tell whoever looks after Cleffolio.',
  },
  provider_failed: {
    title: 'Signing in through the provider didn’t work',
    text: 'Try again. If it keeps happening, tell whoever looks after Cleffolio.',
  },
  provider_expired: {
    title: 'Signing in wasn’t finished',
    text: 'It took too long, or your browser didn’t keep the cookie it needs. Try again from here.',
  },
  email_in_use: {
    title: 'Your email address already has an account',
    text: 'Sign in to that account with its username and password, then link the provider in settings.',
  },
  account_disabled: {
    title: 'Your account is turned off',
    text: 'Ask your admin to turn it on again.',
  },
  other: {
    title: 'Something went wrong',
    text: 'Try again. If it keeps happening, tell whoever looks after Cleffolio.',
  },
} as const satisfies Record<ProviderSignInProblem, unknown> &
  Record<string, { title: string; text: string }>;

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
