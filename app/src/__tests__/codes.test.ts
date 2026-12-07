import { initials, nextCode, recipeCode } from '../lib/codes';

describe('codes', () => {
  it('makes initials', () => {
    expect(initials('[pbc] Peanut Butter Cookies')).toBe('PBC');
    expect(initials('Jelly')).toBe('JEL');
  });
  it('skips taken numbers', () => {
    expect(nextCode('PBC', ['pbc-01', 'PBC-02'])).toBe('PBC-03');
    expect(nextCode('PBC', [])).toBe('PBC-01');
  });
  it('makes a readable recipe code', () => {
    expect(recipeCode('Peanut Butter Cookies', Date.UTC(2026, 11, 6))).toMatch(/^PBC-2026-12-06-[a-z0-9]{2}$/);
  });
});
