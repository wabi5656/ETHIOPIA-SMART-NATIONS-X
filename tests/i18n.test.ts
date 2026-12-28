import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import i18n, {
  DEFAULT_LANGUAGE,
  applyTranslationOverrides,
  getAvailableLanguages,
  registerCustomLanguagePack,
  setAppLanguage,
  validateTranslationCompleteness,
} from '../src/i18n/i18n.ts';

function readJson(relPath: string): Record<string, unknown> {
  const full = path.resolve(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
}

describe('ESN-X Multilingual Localization & Afaan Oromoo Completeness Suite', () => {
  it('1. Sets Afaan Oromoo (om) as the primary default language', () => {
    assert.equal(DEFAULT_LANGUAGE, 'om');
    assert.equal(i18n.language, 'om');
  });

  it('2. Guarantees 100% recursive key parity and zero empty values across om.json, en.json, and am.json', () => {
    const report = validateTranslationCompleteness();
    assert.deepEqual(report.missingInOm, []);
    assert.deepEqual(report.missingInEn, []);
    assert.deepEqual(report.missingInAm, []);
    assert.equal(report.complete, true);
    assert.ok(report.totalKeys >= 250, `Expected >= 250 translation keys, got ${report.totalKeys}`);
    assert.equal(report.omCount, report.enCount);
    assert.equal(report.amCount, report.enCount);
  });

  it('3. Preserves natural Afaan Oromoo Wallaga Lixaa apostrophe grammar, UTF-8, Founder attribution & Legal sections', () => {
    const om = readJson('src/i18n/locales/om.json');
    const en = readJson('src/i18n/locales/en.json');
    const am = readJson('src/i18n/locales/am.json');

    for (const [code, locale] of [
      ['om', om],
      ['en', en],
      ['am', am],
    ] as const) {
      const common = locale.common as Record<string, string>;
      const about = locale.about as Record<string, string>;
      assert.equal(
        common.founderName,
        'Barsiisaa Mitiku Mamo Nagari',
        `Founder name must be preserved accurately in ${code}`,
      );
      assert.ok(about.aboutHeading.trim().length > 0);
      assert.ok(about.aboutBody.trim().length > 20);
      assert.ok(about.instructionsHeading.trim().length > 0);
      assert.ok(about.privacyHeading.trim().length > 0);
      assert.ok(about.privacyBody.trim().length > 20);
      assert.ok(about.termsHeading.trim().length > 0);
      assert.ok(about.termsBody.trim().length > 20);
    }

    const omSerialized = JSON.stringify(om);
    assert.ok(omSerialized.includes("Qindaa'ina"), 'Afaan Oromoo must preserve apostrophe glottal stop');
    assert.ok(omSerialized.includes("Waa'ee"), 'Afaan Oromoo must include natural Waa\'ee phrasing');
    assert.ok(!omSerialized.includes('\uFFFD'), 'om.json must contain valid UTF-8 with zero replacement chars');
  });

  it('4. Supports switching languages, registering extensible language packs, and applying human translation overrides', async () => {
    registerCustomLanguagePack({
      code: 'sid',
      name: 'Sidaamu Afoo',
      nativeName: 'Sidaamu Afoo',
      direction: 'ltr',
      translations: {
        'common.save': 'Suuqi',
        'common.dashboard': 'Xaaddote Gabate',
      },
      updatedBy: 'National Admin',
      updatedAt: '2026-12-16T00:00:00Z',
    });

    const available = getAvailableLanguages([
      {
        code: 'sid',
        name: 'Sidaamu Afoo',
        nativeName: 'Sidaamu Afoo',
        direction: 'ltr',
        translations: { 'common.save': 'Suuqi' },
        updatedBy: 'National Admin',
        updatedAt: '2026-12-16T00:00:00Z',
      },
    ]);
    assert.ok(available.some((l) => l.code === 'om'));
    assert.ok(available.some((l) => l.code === 'sid'));

    await setAppLanguage('sid');
    assert.equal(i18n.t('common.save'), 'Suuqi');

    applyTranslationOverrides([
      {
        id: 'tov-test-1',
        lang: 'om',
        key: 'common.save',
        value: "Olkaa'i (Sirreeffame)",
        reviewedBy: 'Ogeessa Afaan Oromoo',
        reviewedAt: '2026-12-16T00:00:00Z',
      },
    ]);

    await setAppLanguage('om');
    assert.equal(i18n.t('common.save'), "Olkaa'i (Sirreeffame)");
    assert.equal(i18n.t('common.founderName'), 'Barsiisaa Mitiku Mamo Nagari');
  });
});
