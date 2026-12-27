import {
  MAX_WRONG_PINS,
  locksAtLaunch,
  mustSignOutAfterWrongPins,
  shouldOfferPin,
  wrongPinsLeft,
} from './pin-lock';

describe('pin-lock (device bug B1)', () => {
  describe('mustSignOutAfterWrongPins', () => {
    it('signs out at the 10th wrong PIN, not before', () => {
      expect(MAX_WRONG_PINS).toBe(10);
      expect(mustSignOutAfterWrongPins(0)).toBe(false);
      expect(mustSignOutAfterWrongPins(9)).toBe(false);
      expect(mustSignOutAfterWrongPins(10)).toBe(true);
      expect(mustSignOutAfterWrongPins(11)).toBe(true);
    });

    it('never signs out on a broken counter', () => {
      expect(mustSignOutAfterWrongPins(Number.NaN)).toBe(false);
      expect(mustSignOutAfterWrongPins(-3)).toBe(false);
    });
  });

  describe('wrongPinsLeft', () => {
    it('counts down to 0', () => {
      expect(wrongPinsLeft(0)).toBe(10);
      expect(wrongPinsLeft(5)).toBe(5);
      expect(wrongPinsLeft(9)).toBe(1);
      expect(wrongPinsLeft(10)).toBe(0);
      expect(wrongPinsLeft(12)).toBe(0);
    });

    it('treats a broken counter as no wrong PIN yet', () => {
      expect(wrongPinsLeft(Number.NaN)).toBe(10);
      expect(wrongPinsLeft(-1)).toBe(10);
    });
  });

  describe('locksAtLaunch', () => {
    it('asks for the PIN only for a session restored at launch with a PIN set', () => {
      expect(locksAtLaunch('restored', true)).toBe(true);
      expect(locksAtLaunch('restored', false)).toBe(false);
      expect(locksAtLaunch('signed-in', true)).toBe(false);
      expect(locksAtLaunch(null, true)).toBe(false);
    });
  });

  describe('shouldOfferPin', () => {
    it('offers the PIN after a sign-in with an SMS code', () => {
      expect(shouldOfferPin({ start: 'signed-in', hasPin: false, skipped: false })).toBe(true);
    });

    it('does not offer it when a PIN is set or the chef chose Skip', () => {
      expect(shouldOfferPin({ start: 'signed-in', hasPin: true, skipped: false })).toBe(false);
      expect(shouldOfferPin({ start: 'signed-in', hasPin: false, skipped: true })).toBe(false);
    });

    it('does not offer it to a session restored at launch', () => {
      expect(shouldOfferPin({ start: 'restored', hasPin: false, skipped: false })).toBe(false);
      expect(shouldOfferPin({ start: null, hasPin: false, skipped: false })).toBe(false);
    });
  });
});
