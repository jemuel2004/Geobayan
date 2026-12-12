import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  groupKey,
  looksLikeRecoveryCode,
  matchTotp,
  newRecoveryCode,
  newTotpKey,
  normalizeRecoveryCode,
  otpauthUri,
  recoveryCodeHash,
  totpCode,
  totpStep,
} from '../src/modules/auth/totp.js';

// RFC 6238 appendix B, SHA-1 key.
const RFC_KEY = Buffer.from('12345678901234567890', 'ascii');

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    const cases: [number, string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [seconds, code] of cases) {
      expect(totpCode(RFC_KEY, totpStep(seconds * 1000), 8)).toBe(code);
      expect(totpCode(RFC_KEY, totpStep(seconds * 1000))).toBe(code.slice(2));
    }
  });

  it('round-trips base32 (RFC 4648 vectors)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Encode(Buffer.from('fo'))).toBe('MZXQ');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb oi====').toString()).toBe('foobar');
    const key = newTotpKey();
    expect(base32Decode(base32Encode(key)).equals(key)).toBe(true);
    expect(base32Decode(groupKey(key)).equals(key)).toBe(true);
    expect(() => base32Decode('ABC1')).toThrow();
  });

  it('accepts the current code and one step either side, nothing further', () => {
    const key = newTotpKey();
    const now = Date.UTC(2026, 11, 13, 4, 0, 10);
    const step = totpStep(now);
    expect(matchTotp(key, totpCode(key, step), now)).toBe(step);
    expect(matchTotp(key, totpCode(key, step - 1), now)).toBe(step - 1);
    expect(matchTotp(key, totpCode(key, step + 1), now)).toBe(step + 1);
    const far = totpCode(key, step - 3);
    if (![step - 1, step, step + 1].some((s) => totpCode(key, s) === far)) expect(matchTotp(key, far, now)).toBeNull();
    expect(matchTotp(key, `${totpCode(key, step).slice(0, 3)} ${totpCode(key, step).slice(3)}`, now)).toBe(step);
    expect(matchTotp(key, '12345', now)).toBeNull();
    expect(matchTotp(key, 'abcdef', now)).toBeNull();
  });

  it('builds the otpauth link apps read', () => {
    const uri = otpauthUri(Buffer.from('foobar'), 'GeoBayan LGU', 'ana@lgu.gov.ph');
    expect(uri.startsWith('otpauth://totp/GeoBayan%20LGU:ana%40lgu.gov.ph?')).toBe(true);
    const params = new URL(uri.replace('otpauth://', 'https://')).searchParams;
    expect(params.get('secret')).toBe('MZXW6YTBOI');
    expect(params.get('issuer')).toBe('GeoBayan LGU');
    expect(params.get('digits')).toBe('6');
    expect(params.get('period')).toBe('30');
  });

  it('makes readable recovery codes', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(looksLikeRecoveryCode(code)).toBe(true);
    expect(looksLikeRecoveryCode('123456')).toBe(false);
    expect(normalizeRecoveryCode(` ${code.toLowerCase()} `)).toBe(code.replace('-', ''));
    expect(new Set(Array.from({ length: 50 }, newRecoveryCode)).size).toBe(50);
  });

  it('hashes recovery codes however they are typed, differently for each account', async () => {
    const code = newRecoveryCode();
    const hash = await recoveryCodeHash(code, 'account-a');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await recoveryCodeHash(code.replace('-', ' ').toLowerCase(), 'account-a')).toBe(hash);
    expect(await recoveryCodeHash(code, 'account-b')).not.toBe(hash);
  });
});
