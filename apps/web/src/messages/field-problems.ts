import type { FieldProblem } from '@cleffolio/contracts';
import type { TFunction } from 'i18next';

/** What to tell someone about a field that breaks a rule. */
export const describeFieldProblem = (t: TFunction, problem: FieldProblem): string =>
  'limit' in problem
    ? t(`fieldErrors.${problem.reason}`, { count: problem.limit })
    : t(`fieldErrors.${problem.reason}`);
