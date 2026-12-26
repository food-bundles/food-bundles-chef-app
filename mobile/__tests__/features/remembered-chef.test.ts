import { describe, it, expect } from '@jest/globals';
import { firstNameOf, maskPhone } from '@/features/authentication/remembered-chef';

describe('firstNameOf (Welcome back, <name>)', () => {
  it('takes the first word of the saved name', () => {
    expect(firstNameOf('Aline Uwase')).toBe('Aline');
    expect(firstNameOf('  Eric  ')).toBe('Eric');
  });

  it('is null before a name was saved', () => {
    expect(firstNameOf(null)).toBeNull();
    expect(firstNameOf(undefined)).toBeNull();
    expect(firstNameOf('   ')).toBeNull();
  });
});

describe('maskPhone', () => {
  it('shows only the last 3 digits', () => {
    expect(maskPhone('+250788123456')).toBe('••• ••• 456');
    expect(maskPhone('+33 6 12 34 56 78')).toBe('••• ••• 678');
  });

  it('never shows a short or empty number', () => {
    expect(maskPhone('')).toBe('•••');
    expect(maskPhone('+12')).toBe('•••');
  });
});
