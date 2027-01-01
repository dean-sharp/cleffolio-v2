import { useTranslation } from 'react-i18next';
import { codeOf } from '../api.ts';
import { Notice } from '../components/Notice.tsx';
import enGB from '../messages/en-GB.json';

/** Why getting in didn't work: an error code of the API that has a message, or `other`. */
export type Problem = keyof typeof enGB.problemNotices;

export function problemOf(response: { data?: unknown }): Problem {
  const code = codeOf(response);
  return code !== undefined && Object.hasOwn(enGB.problemNotices, code)
    ? (code as Problem)
    : 'other';
}

export function ProblemNotice({ problem }: { problem: Problem }) {
  const { t } = useTranslation();
  return (
    <Notice tone="attention" title={t(`problemNotices.${problem}.title`)}>
      {t(`problemNotices.${problem}.text`)}
    </Notice>
  );
}
