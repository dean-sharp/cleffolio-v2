import { useTranslation } from 'react-i18next';
import { Notice } from '../components/Notice.tsx';
import { useSession } from './session.ts';

/**
 * For someone who tried to sign in through the provider while this browser was signed in already, such
 * as from a sign-in screen left open in another tab. They are in the app, but not because of that.
 */
export function RefusedSignInNotice() {
  const { t } = useTranslation();
  const { user, refusedSignIn, dismissRefusedSignIn } = useSession();
  if (!refusedSignIn) return null;
  return (
    <div className="refused-sign-in">
      <Notice
        tone="attention"
        title={t(`problemNotices.${refusedSignIn}.title`)}
        onDismiss={dismissRefusedSignIn}
      >
        {t(`stillSignedInNotices.${refusedSignIn}.text`, { displayName: user.displayName })}
      </Notice>
    </div>
  );
}
