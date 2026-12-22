import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_114_SURAHS,
  JUZ_DATA,
  MUSHAF_TOTAL_PAGES,
  beginAyahHighlight,
  clampArabicFontSize,
  clampCardWidthPct,
  clampMushafPage,
  clampPlaybackSpeed,
  clampScreenZoom,
  completeActiveAyahHighlight,
  getLayoutPresetPatch,
  getVerseHighlightStatus,
  mergeQuranPreferences,
  parseSurahAyahJump,
} from './quranMetadata';

test('114 Surahs and 30 Juz metadata are complete and accurately indexed', () => {
  assert.equal(ALL_114_SURAHS.length, 114);
  assert.equal(ALL_114_SURAHS[0].englishName, 'Al-Faatiha');
  assert.equal(ALL_114_SURAHS[113].englishName, 'An-Naas');
  assert.equal(JUZ_DATA.length, 30);
  assert.equal(JUZ_DATA[0].surahNumber, 1);
  assert.equal(JUZ_DATA[0].ayahNumber, 1);
  assert.equal(JUZ_DATA[0].indopakPage, 1);
  assert.equal(JUZ_DATA[29].surahNumber, 78);
  assert.equal(JUZ_DATA[29].ayahNumber, 1);
  assert.equal(JUZ_DATA[29].indopakPage, 586);
  assert.equal(MUSHAF_TOTAL_PAGES, 610);
});

test('Blue -> Green live audio highlighting state transitions behave deterministically', () => {
  let state = { activeVerseKey: null as string | null, completedVerseKeys: [] as string[] };
  state = beginAyahHighlight(state, '114:1', true);
  assert.equal(getVerseHighlightStatus(state, '114:1', true), 'active');
  assert.equal(getVerseHighlightStatus(state, '114:2', true), 'none');

  // Advancing to Ayah 2 turns Ayah 1 GREEN (completed) and Ayah 2 BLUE (active)
  state = beginAyahHighlight(state, '114:2', true);
  assert.equal(getVerseHighlightStatus(state, '114:1', true), 'completed');
  assert.equal(getVerseHighlightStatus(state, '114:2', true), 'active');

  // Finishing Ayah 2 marks it completed
  state = completeActiveAyahHighlight(state, true);
  assert.equal(getVerseHighlightStatus(state, '114:1', true), 'completed');
  assert.equal(getVerseHighlightStatus(state, '114:2', true), 'completed');

  // Disabling highlighting hides visual status cleanly
  assert.equal(getVerseHighlightStatus(state, '114:1', false), 'none');
});

test('Mushaf page bounds, font/zoom/card-width/speed clamping, and Surah:Ayah parser work accurately', () => {
  assert.equal(clampMushafPage(0), 1);
  assert.equal(clampMushafPage(615), 610);
  assert.equal(clampMushafPage(586), 586);

  assert.equal(clampArabicFontSize(10), 18);
  assert.equal(clampArabicFontSize(80), 64);
  assert.equal(clampCardWidthPct(30), 55);
  assert.equal(clampCardWidthPct(120), 100);
  assert.equal(clampCardWidthPct(84), 84);
  assert.equal(clampScreenZoom(0.2), 0.8);
  assert.equal(clampScreenZoom(3.5), 2.2);
  assert.equal(clampPlaybackSpeed(0.2), 0.5);
  assert.equal(clampPlaybackSpeed(2.7), 2.0);
  assert.equal(clampPlaybackSpeed(1.25), 1.25);
  assert.equal(clampPlaybackSpeed(1.1000000001), 1.1);

  assert.deepEqual(parseSurahAyahJump('5', 114, 6), { surahNumber: 114, ayahNumber: 5 });
  assert.deepEqual(parseSurahAyahJump('2:255', 114, 6), { surahNumber: 2, ayahNumber: 255 });
  assert.equal(parseSurahAyahJump('', 114, 6), null);

  const centered = mergeQuranPreferences(getLayoutPresetPatch('centered'));
  assert.equal(centered.textAlign, 'center');
  assert.equal(centered.readingLayout, 'centered');
  assert.equal(centered.mushafReciteHintDismissed, false);
  assert.equal(mergeQuranPreferences({ playbackSpeed: 3.0 }).playbackSpeed, 2.0);
  assert.equal(mergeQuranPreferences({ cardWidthPct: 20 }).cardWidthPct, 55);
  assert.equal(mergeQuranPreferences({ mushafReciteHintDismissed: true }).mushafReciteHintDismissed, true);
});
