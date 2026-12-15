import { describe, expect, it } from '@jest/globals';
import { resolveImageUrl } from '@/lib/image-url';

const API = 'https://api.example.com/api/v1';

describe('resolveImageUrl', () => {
  it('keeps a full https URL (Cloudinary)', () => {
    expect(resolveImageUrl('https://res.cloudinary.com/x/chefs/a.jpg', API)).toBe(
      'https://res.cloudinary.com/x/chefs/a.jpg',
    );
  });

  it('puts a local storage path on the API origin, not under /api/v1', () => {
    expect(resolveImageUrl('/storage/chefs/a.jpg', API)).toBe(
      'https://api.example.com/storage/chefs/a.jpg',
    );
    expect(resolveImageUrl('/storage/k.jpg', 'http://192.168.1.4:8000/api/v1')).toBe(
      'http://192.168.1.4:8000/storage/k.jpg',
    );
  });

  it('returns null for no image or something it cannot load', () => {
    expect(resolveImageUrl(null, API)).toBeNull();
    expect(resolveImageUrl('   ', API)).toBeNull();
    expect(resolveImageUrl('chefs/a.jpg', API)).toBeNull();
    expect(resolveImageUrl('/storage/a.jpg', '')).toBeNull();
  });
});
