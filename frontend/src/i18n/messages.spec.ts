import { describe, expect, it } from 'vitest';
import { getMessages } from './messages';

describe('i18n messages', () => {
  it('provides matching top-level keys for English and Gujarati', () => {
    const en = getMessages('en');
    const gu = getMessages('gu');

    expect(Object.keys(gu)).toEqual(Object.keys(en));
    expect(Object.keys(gu.auth)).toEqual(Object.keys(en.auth));
    expect(Object.keys(gu.users)).toEqual(Object.keys(en.users));
    expect(Object.keys(gu.settings)).toEqual(Object.keys(en.settings));
  });
});
