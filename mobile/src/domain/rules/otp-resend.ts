/**
 * Sign-in code: where it went and when it can be sent again (device test, session 7: the
 * code did not arrive and the verify screen had no way to ask for a new one).
 */

/** Seconds the backend waits before another code (OTP_RESEND_COOLDOWN_SECONDS). */
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export type OtpChannel = 'sms' | 'email';

/** Channels from the server, or from a route param ("sms,email"); SMS when unknown. */
export function parseOtpChannels(
  value: string | readonly string[] | null | undefined,
): OtpChannel[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const out: OtpChannel[] = [];
  for (const v of raw) {
    const c = v.trim();
    if ((c === 'sms' || c === 'email') && !out.includes(c)) out.push(c);
  }
  return out.length > 0 ? out : ['sms'];
}

/** Translation key for "Sent by SMS to …" / "by SMS and to your email" / "to your email". */
export function otpSentKey(channels: readonly OtpChannel[]): string {
  const sms = channels.includes('sms');
  const email = channels.includes('email');
  if (sms && email) return 'auth.sentBoth';
  if (email) return 'auth.sentEmail';
  return 'auth.sentSms';
}

/** Whole seconds left before "Resend" is allowed (0 when allowed). */
export function resendSecondsLeft(
  sentAtMs: number,
  nowMs: number,
  cooldownSeconds: number = OTP_RESEND_COOLDOWN_SECONDS,
): number {
  if (!Number.isFinite(sentAtMs) || !Number.isFinite(nowMs)) return 0;
  const left = Math.ceil((sentAtMs + cooldownSeconds * 1000 - nowMs) / 1000);
  return Math.max(0, Math.min(cooldownSeconds, left));
}
