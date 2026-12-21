import {
  FB_POLL_MAX_MS,
  fbCheckoutMethod,
  fbDeliveryDates,
  fbHiddenMethods,
  fbOrderStatusKey,
  fbMailtoUrl,
  fbOrderStepIndex,
  fbPaymentGivesLink,
  fbPaymentKind,
  fbPaymentPayer,
  fbPaymentPhase,
  fbPaymentSupported,
  fbShareMessage,
  fbShouldPoll,
  fbSmsUrl,
  fbUsableMethods,
  fbWhatsAppUrl,
  validateFbCheckout,
  type FbCheckoutForm,
} from '@/domain/calculations/fb-payment';

describe('fbPaymentKind', () => {
  it('maps the names Food Bundles checks at checkout', () => {
    expect(fbPaymentKind('MOBILE_MONEY')).toBe('momo');
    // Checkout only upper-cases the name: spaces are not underscores.
    expect(fbPaymentKind('mobile money')).toBe('other');
    expect(fbPaymentKind('mobile_money')).toBe('momo');
    expect(fbPaymentKind('CARD')).toBe('card');
    expect(fbPaymentKind('CASH')).toBe('wallet');
    expect(fbPaymentKind('VOUCHER')).toBe('voucher');
    expect(fbPaymentKind('BANK_TRANSFER')).toBe('bank');
    // A display name Food Bundles' checkout would refuse ("Unsupported payment method").
    expect(fbPaymentKind('MTN Mobile Money')).toBe('other');
  });

  it('only momo, card and wallet are supported; only card gives a link', () => {
    expect(fbPaymentSupported('momo')).toBe(true);
    expect(fbPaymentSupported('card')).toBe(true);
    expect(fbPaymentSupported('wallet')).toBe(true);
    expect(fbPaymentSupported('voucher')).toBe(false);
    expect(fbPaymentSupported('bank')).toBe(false);
    expect(fbPaymentSupported('other')).toBe(false);
    expect(fbPaymentGivesLink('card')).toBe(true);
    expect(fbPaymentGivesLink('momo')).toBe(false);
    expect(fbPaymentGivesLink('wallet')).toBe(false);
  });

  it('the restaurant pays with the wallet, the chef otherwise', () => {
    expect(fbPaymentPayer('wallet')).toBe('restaurant');
    expect(fbPaymentPayer('momo')).toBe('chef');
    expect(fbPaymentPayer('card')).toBe('chef');
  });
});

describe('fbPaymentPhase and polling', () => {
  it('reads the statuses', () => {
    expect(fbPaymentPhase('COMPLETED', 'CONFIRMED')).toBe('paid');
    expect(fbPaymentPhase('VOUCHER_CREDIT')).toBe('paid');
    expect(fbPaymentPhase('PROCESSING', 'PENDING')).toBe('waiting');
    expect(fbPaymentPhase('PENDING')).toBe('waiting');
    expect(fbPaymentPhase('FAILED', 'CANCELLED')).toBe('failed');
    expect(fbPaymentPhase('PROCESSING', 'CANCELLED')).toBe('failed');
    expect(fbPaymentPhase('SOMETHING_NEW')).toBe('waiting');
  });

  it('polls while waiting, for at most about 3 minutes', () => {
    expect(fbShouldPoll('waiting', 0, 5_000)).toBe(true);
    expect(fbShouldPoll('waiting', 0, FB_POLL_MAX_MS)).toBe(false);
    expect(fbShouldPoll('paid', 0, 5_000)).toBe(false);
    expect(fbShouldPoll('failed', 0, 5_000)).toBe(false);
  });

  it('places the order on its delivery step', () => {
    expect(fbOrderStepIndex('PENDING')).toBe(0);
    expect(fbOrderStepIndex('in_transit')).toBe(4);
    expect(fbOrderStepIndex('DELIVERED')).toBe(5);
    expect(fbOrderStepIndex('CANCELLED')).toBe(-1);
  });
});

describe('sharing a payment link', () => {
  const link = 'https://checkout.flutterwave.com/v3/hosted/pay/abc';

  it('uses the default text, or the custom text with the link added', () => {
    expect(fbShareMessage(`Pay order 12: ${link}`, '  ', link)).toBe(`Pay order 12: ${link}`);
    expect(fbShareMessage('x', 'Please pay today', link)).toBe(`Please pay today\n${link}`);
    expect(fbShareMessage('x', `Pay here ${link}`, link)).toBe(`Pay here ${link}`);
  });

  it('builds encoded mailto, sms and wa.me links', () => {
    expect(fbMailtoUrl('Order 12', 'a & b')).toBe('mailto:?subject=Order%2012&body=a%20%26%20b');
    expect(fbSmsUrl('hi there', 'ios')).toBe('sms:&body=hi%20there');
    expect(fbSmsUrl('hi there', 'android')).toBe('sms:?body=hi%20there');
    expect(fbWhatsAppUrl('pay: x')).toBe('https://wa.me/?text=pay%3A%20x');
  });
});

describe('validateFbCheckout', () => {
  const form: FbCheckoutForm = {
    billingName: 'Chef Aline',
    billingEmail: '',
    billingPhone: '0788123456',
    billingAddress: 'KG 11 Ave, Kigali',
    deliveryDate: '2026-12-16',
  };

  it('accepts a complete form', () => {
    expect(validateFbCheckout(form, 'momo', '2026-12-15')).toEqual({});
  });

  it('requires an address (a registered restaurant has no location) and a method', () => {
    expect(validateFbCheckout({ ...form, billingAddress: ' ' }, null, '2026-12-15')).toEqual({
      billingAddress: 'required',
      payment: 'required',
    });
  });

  it('checks the Mobile Money number, email, date and unsupported methods', () => {
    expect(
      validateFbCheckout({ ...form, billingPhone: '0712345678' }, 'momo', '2026-12-15'),
    ).toEqual({
      billingPhone: 'invalid',
    });
    // Any phone for card or wallet; a valid email when one is given.
    expect(validateFbCheckout({ ...form, billingPhone: '+33 6 12' }, 'card', '2026-12-15')).toEqual(
      {},
    );
    expect(validateFbCheckout({ ...form, billingEmail: 'nope' }, 'card', '2026-12-15')).toEqual({
      billingEmail: 'invalid',
    });
    expect(
      validateFbCheckout({ ...form, deliveryDate: '2026-12-14' }, 'wallet', '2026-12-15'),
    ).toEqual({
      deliveryDate: 'invalid',
    });
    expect(validateFbCheckout(form, 'voucher', '2026-12-15')).toEqual({ payment: 'invalid' });
  });
});

describe('fbDeliveryDates', () => {
  it('lists the next days across a month end', () => {
    expect(fbDeliveryDates('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(fbDeliveryDates('bad')).toEqual([]);
  });
});

describe('fbUsableMethods', () => {
  it('keeps Mobile Money, Card and wallet in that order and hides the rest', () => {
    const list = [
      { id: '1', name: 'VOUCHER' },
      { id: '2', name: 'CASH' },
      { id: '3', name: 'BANK_TRANSFER' },
      { id: '4', name: 'CARD' },
      { id: '5', name: 'MOBILE_MONEY' },
      { id: '6', name: 'Cash on Delivery' },
    ];
    expect(fbUsableMethods(list).map((m) => m.id)).toEqual(['5', '4', '2']);
  });
});

describe('payment method names from the Food Bundles seed', () => {
  // food-bundles-backend prisma/seed.ts PAYMENT_METHODS (checked at b9c991d, unchanged since 0b98d1c).
  const SEEDED = ['MTN Mobile Money', 'Airtel Money', 'Cash on Delivery', 'Wallet'];

  it('checkout refuses every seeded name, so the app hides them all and says why', () => {
    for (const name of SEEDED) {
      expect(fbCheckoutMethod(name)).toBeNull();
      expect(fbPaymentKind(name)).toBe('other');
    }
    const seeded = SEEDED.map((name, i) => ({ id: `pm-${i}`, name }));
    expect(fbUsableMethods(seeded)).toEqual([]);
    expect(fbHiddenMethods(seeded)).toEqual({ refused: SEEDED, notInApp: [] });
  });

  it('maps the names checkout handles to the enum the app sends', () => {
    expect(fbCheckoutMethod('MOBILE_MONEY')).toBe('MOBILE_MONEY');
    expect(fbCheckoutMethod('Mobile_Money')).toBe('MOBILE_MONEY');
    expect(fbCheckoutMethod('card')).toBe('CARD');
    expect(fbCheckoutMethod('Cash')).toBe('CASH');
    expect(fbCheckoutMethod('VOUCHER')).toBe('VOUCHER');
    expect(fbCheckoutMethod('BANK_TRANSFER')).toBe('BANK_TRANSFER');
    expect(fbCheckoutMethod(' CARD')).toBeNull();
  });

  it('lists methods checkout takes but the app cannot complete yet', () => {
    const list = [
      { name: 'VOUCHER' },
      { name: 'BANK_TRANSFER' },
      { name: 'CARD' },
      { name: 'VOUCHER' },
    ];
    expect(fbHiddenMethods(list)).toEqual({ refused: [], notInApp: ['voucher', 'bank'] });
  });
});

describe('fbOrderStatusKey', () => {
  it('maps a known Food Bundles status to its label and anything else to the generic one', () => {
    expect(fbOrderStatusKey('IN_TRANSIT')).toBe('fbOrder.statuses.IN_TRANSIT');
    expect(fbOrderStatusKey('in_transit')).toBe('fbOrder.statuses.unknown');
    expect(fbOrderStatusKey('SOMETHING_NEW')).toBe('fbOrder.statuses.unknown');
  });
});
