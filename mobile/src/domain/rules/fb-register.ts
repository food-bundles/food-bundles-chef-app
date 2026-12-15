/**
 * Checks for "Create my restaurant on Food Bundles" (feedback round 3, R4), mirroring the
 * Food Bundles register rules read in food-bundles-backend (mobile auth controller and
 * createRestaurantService): name, email, phone and TIN are required; the TIN is exactly 9
 * digits and not all zeros (utils/validateTin.ts). Food Bundles has no password rule for
 * restaurants; the app asks for at least 8 characters (the rule Food Bundles uses when a
 * password is changed).
 */

export interface FbRegisterForm {
  name: string;
  email: string;
  phone: string;
  tin: string;
  password: string;
  confirm: string;
}

export type FbRegisterField = keyof FbRegisterForm;

/** Error codes per field; the screen maps them to translated text. */
export type FbRegisterError =
  | 'required'
  | 'name_short'
  | 'email_invalid'
  | 'phone_invalid'
  | 'tin_invalid'
  | 'password_short'
  | 'confirm_mismatch';

export const FB_PASSWORD_MIN = 8;

/** A 9-digit TIN that is not all zeros (Food Bundles validateTIN). */
export function isValidTin(tin: string): boolean {
  const t = tin.trim();
  return /^\d{9}$/.test(t) && t !== '000000000';
}

/** Phone in international form (+ and 9 to 15 digits) or a local number of 9 to 15 digits. */
export function isValidPhone(phone: string): boolean {
  return /^\+?\d{9,15}$/.test(phone.replace(/[\s-]/g, ''));
}

/** Email with one @ and a dot in the domain. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Phone as sent to Food Bundles (spaces and dashes removed). Verify-otp must use the same text. */
export function normalizeFbPhone(phone: string): string {
  return phone.replace(/[\s-]/g, '');
}

/** Field errors; an empty object means the form can be sent. */
export function validateFbRegister(
  form: FbRegisterForm,
): Partial<Record<FbRegisterField, FbRegisterError>> {
  const errors: Partial<Record<FbRegisterField, FbRegisterError>> = {};
  const name = form.name.trim();
  if (!name) errors.name = 'required';
  else if (name.length < 2) errors.name = 'name_short';
  if (!form.email.trim()) errors.email = 'required';
  else if (!isValidEmail(form.email)) errors.email = 'email_invalid';
  if (!form.phone.trim()) errors.phone = 'required';
  else if (!isValidPhone(form.phone)) errors.phone = 'phone_invalid';
  if (!form.tin.trim()) errors.tin = 'required';
  else if (!isValidTin(form.tin)) errors.tin = 'tin_invalid';
  if (!form.password) errors.password = 'required';
  else if (form.password.length < FB_PASSWORD_MIN) errors.password = 'password_short';
  if (form.confirm !== form.password) errors.confirm = 'confirm_mismatch';
  return errors;
}

/** Known Food Bundles refusals at register / verify, mapped to app text (server text is never shown). */
export type FbRegisterRefusal = 'tin_taken' | 'contact_taken' | 'tin_invalid' | 'otp_invalid';

/**
 * Recognise a Food Bundles refusal from its message (food-bundles-backend userServices.ts
 * createRestaurantService, person.service.ts prepareRoleProfile, otp.service.ts verifyOTP).
 * Null for anything else (the generic error text is used).
 */
export function fbRegisterRefusal(serverMessage: string | undefined): FbRegisterRefusal | null {
  const m = (serverMessage ?? '').toLowerCase();
  if (!m) return null;
  if (m.includes('tin already exists')) return 'tin_taken';
  if (m.includes('already has a food bundles account') || m.includes('already used by another')) {
    return 'contact_taken';
  }
  if (m.includes('invalid tin')) return 'tin_invalid';
  if (m.includes('invalid or expired otp')) return 'otp_invalid';
  return null;
}
