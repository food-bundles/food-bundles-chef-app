import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PasscodeModal } from '@/components/security/PasscodeModal';
import { PasscodeSuggestionModal } from '@/components/security/PasscodeSuggestionModal';
import { shouldOfferPin } from '@/domain/rules/pin-lock';
import { useSignInGreeting } from '@/features/authentication/sign-in-greeting';
import { canUseBiometrics } from '@/services/biometrics';
import {
  hasPasscode,
  hasShownPasscodeSuggestion,
  markPasscodeSuggestionShown,
  usePasscodeStore,
} from '@/store/passcode-store';
import { useSessionStore } from '@/store/session-store';

/** iOS cannot open a modal while the previous one is still closing. */
const NEXT_MODAL_DELAY_MS = 400;

/**
 * "Set a PIN to open the app faster" once after a sign-in with an SMS code (device bug B1): at
 * the end of onboarding, or the first time an existing chef signs in on this phone. Skip is
 * remembered for this chef on this phone (the PIN can still be set in Profile). It waits until
 * the "Welcome back" greeting is gone. Reuses the existing passcode dialogs (salted hash).
 */
export function PinOfferHost() {
  const { t } = useTranslation();
  const chefId = useSessionStore((s) => s.chef?.id ?? null);
  const start = useSessionStore((s) => s.sessionSource);
  const greetingShowing = useSignInGreeting((s) => s.greeting?.kind === 'returning');
  const refreshPasscodeStatus = usePasscodeStore((s) => s.refreshPasscodeStatus);
  const [step, setStep] = useState<'none' | 'offer' | 'set'>('none');
  const [biometrics, setBiometrics] = useState(false);
  const decidedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!chefId || start !== 'signed-in' || greetingShowing) return undefined;
    if (decidedFor.current === chefId) return undefined;
    let active = true;
    void Promise.all([
      hasPasscode(chefId),
      hasShownPasscodeSuggestion(chefId),
      canUseBiometrics(),
    ]).then(([hasPin, skipped, biometricsAvailable]) => {
      if (!active) return;
      decidedFor.current = chefId;
      setBiometrics(biometricsAvailable);
      if (shouldOfferPin({ start, hasPin, skipped })) setStep('offer');
    });
    return () => {
      active = false;
    };
  }, [chefId, start, greetingShowing]);

  if (!chefId) return null;

  const skip = () => {
    setStep('none');
    // If the phone cannot save Skip, the offer only shows again at the next sign-in.
    void markPasscodeSuggestionShown(chefId).catch(() => undefined);
  };

  const message = biometrics
    ? `${t('security.pinOfferBody')} ${t('security.pinOfferBiometrics')}`
    : t('security.pinOfferBody');

  return (
    <>
      <PasscodeSuggestionModal
        visible={step === 'offer'}
        title={t('security.pinOfferTitle')}
        message={message}
        setUpLabel={t('security.pinOfferSet')}
        dismissLabel={t('security.pinOfferSkip')}
        onSetUp={() => {
          setStep('none');
          setTimeout(() => setStep('set'), NEXT_MODAL_DELAY_MS);
        }}
        onDismiss={skip}
      />
      <PasscodeModal
        visible={step === 'set'}
        mode="set"
        chefId={chefId}
        onDismiss={skip}
        onSuccess={() => {
          setStep('none');
          void refreshPasscodeStatus(chefId);
        }}
      />
    </>
  );
}
