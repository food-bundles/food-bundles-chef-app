import { otpSentKey, parseOtpChannels, resendSecondsLeft } from './otp-resend';

describe('parseOtpChannels', () => {
  it('reads a list or a comma string and drops unknown values', () => {
    expect(parseOtpChannels(['sms', 'email'])).toEqual(['sms', 'email']);
    expect(parseOtpChannels('email,sms,fax')).toEqual(['email', 'sms']);
    expect(parseOtpChannels('sms,sms')).toEqual(['sms']);
  });

  it('assumes SMS when nothing usable is given', () => {
    expect(parseOtpChannels(undefined)).toEqual(['sms']);
    expect(parseOtpChannels('')).toEqual(['sms']);
    expect(parseOtpChannels(['fax'])).toEqual(['sms']);
  });
});

describe('otpSentKey', () => {
  it('names where the code went', () => {
    expect(otpSentKey(['sms'])).toBe('auth.sentSms');
    expect(otpSentKey(['sms', 'email'])).toBe('auth.sentBoth');
    expect(otpSentKey(['email'])).toBe('auth.sentEmail');
  });
});

describe('resendSecondsLeft', () => {
  it('counts down from the cooldown and stops at 0', () => {
    expect(resendSecondsLeft(0, 0, 60)).toBe(60);
    expect(resendSecondsLeft(0, 59_001, 60)).toBe(1);
    expect(resendSecondsLeft(0, 60_000, 60)).toBe(0);
    expect(resendSecondsLeft(0, 90_000, 60)).toBe(0);
  });

  it('never exceeds the cooldown (clock moved back) and is 0 for bad times', () => {
    expect(resendSecondsLeft(10_000, 0, 60)).toBe(60);
    expect(resendSecondsLeft(Number.NaN, 0, 60)).toBe(0);
  });
});
