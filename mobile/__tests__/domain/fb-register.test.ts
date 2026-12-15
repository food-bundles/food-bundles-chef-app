import {
  FB_OTP_GUARD_START,
  fbOtpAfterWrong,
  fbOtpTriesLeft,
  fbOtpWaitSeconds,
  fbRegisterRefusal,
  isValidTin,
  normalizeFbPhone,
  validateFbRegister,
  type FbRegisterForm,
} from '@/domain/rules/fb-register';
import { fbSetupState } from '@/features/food-bundles/fb-connect';

const good: FbRegisterForm = {
  name: 'Food Court',
  email: 'kitchen@example.com',
  phone: '+250 788 000 000',
  tin: '123456789',
  password: 'secret-pass',
  confirm: 'secret-pass',
};

describe('validateFbRegister', () => {
  it('accepts a complete form', () => {
    expect(validateFbRegister(good)).toEqual({});
  });

  it('requires every field', () => {
    expect(
      validateFbRegister({ name: '', email: '', phone: '', tin: '', password: '', confirm: '' }),
    ).toEqual({
      name: 'required',
      email: 'required',
      phone: 'required',
      tin: 'required',
      password: 'required',
    });
  });

  it('checks the TIN like Food Bundles (9 digits, not all zeros)', () => {
    expect(isValidTin('123456789')).toBe(true);
    expect(isValidTin('12345678')).toBe(false);
    expect(isValidTin('1234567890')).toBe(false);
    expect(isValidTin('000000000')).toBe(false);
    expect(isValidTin('12345678a')).toBe(false);
    expect(validateFbRegister({ ...good, tin: '000000000' }).tin).toBe('tin_invalid');
  });

  it('checks email, phone, password length and confirmation', () => {
    expect(
      validateFbRegister({
        ...good,
        name: 'A',
        email: 'nope',
        phone: '12ab',
        password: 'short',
        confirm: 'other',
      }),
    ).toEqual({
      name: 'name_short',
      email: 'email_invalid',
      phone: 'phone_invalid',
      password: 'password_short',
      confirm: 'confirm_mismatch',
    });
  });

  it('sends the phone without spaces or dashes', () => {
    expect(normalizeFbPhone('+250 788-000 000')).toBe('+250788000000');
  });
});

describe('fbSetupState', () => {
  const restaurant = { kind: 'restaurant' as const, permissions: [] };
  const affiliate = (permissions: string[]) => ({ kind: 'affiliate' as const, permissions });

  it('is ready for a restaurant account or an affiliate allowed to order', () => {
    expect(fbSetupState(true, restaurant, false)).toBe('ready');
    expect(fbSetupState(true, affiliate(['orders.place']), false)).toBe('ready');
  });

  it('asks to set up, or to sign in again after an expiry', () => {
    expect(fbSetupState(true, null, false)).toBe('not_connected');
    expect(fbSetupState(true, null, true)).toBe('expired');
  });

  it('reports a missing permission and an unconfigured build', () => {
    expect(fbSetupState(true, affiliate([]), false)).toBe('no_order_permission');
    expect(fbSetupState(false, restaurant, false)).toBe('not_configured');
  });
});

describe('fbRegisterRefusal', () => {
  it('recognises the Food Bundles refusals', () => {
    expect(
      fbRegisterRefusal('Failed to create restaurant: A restaurant with this TIN already exists'),
    ).toBe('tin_taken');
    expect(
      fbRegisterRefusal(
        "This email or phone already has a Food Bundles account. Enter that account's password to add the Restaurant role to it",
      ),
    ).toBe('contact_taken');
    expect(fbRegisterRefusal('Invalid TIN format. TIN must be a 9-digit number')).toBe(
      'tin_invalid',
    );
    expect(fbRegisterRefusal('Invalid or expired OTP')).toBe('otp_invalid');
    expect(fbRegisterRefusal('Something else')).toBeNull();
    expect(fbRegisterRefusal(undefined)).toBeNull();
  });
});

describe('SMS code guard', () => {
  const now = 1_000_000;

  it('allows 5 wrong codes, then a 60 s wait', () => {
    let guard = FB_OTP_GUARD_START;
    for (let i = 1; i <= 4; i += 1) {
      guard = fbOtpAfterWrong(guard, now);
      expect(fbOtpTriesLeft(guard)).toBe(5 - i);
      expect(fbOtpWaitSeconds(guard, now)).toBe(0);
    }
    guard = fbOtpAfterWrong(guard, now);
    expect(fbOtpWaitSeconds(guard, now)).toBe(60);
    expect(fbOtpWaitSeconds(guard, now + 59_500)).toBe(1);
    expect(fbOtpWaitSeconds(guard, now + 60_000)).toBe(0);
    expect(fbOtpTriesLeft(guard)).toBe(5);
  });
});
