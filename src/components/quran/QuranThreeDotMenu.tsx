import React from 'react';
import {
  AlignCenter,
  AlignRight,
  BookMarked,
  BookOpen,
  FileText,
  HelpCircle,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  ENGLISH_EDITIONS,
  QURAN_RECITERS,
  type QuranReaderPreferences,
  type ReadingLayoutPreset,
  type ReadingThemeMode,
  type RepeatAudioMode,
  type TranslationMode,
  URDU_EDITIONS,
  getLayoutPresetPatch,
} from '../../shared/quranMetadata';
import type { PublicRoute } from '../NavbarAndFooter';
import type { QuranThemeClasses } from './QuranTypes';

interface QuranThreeDotMenuProps {
  open: boolean;
  onClose: () => void;
  theme: QuranThemeClasses;
  prefs: QuranReaderPreferences;
  repeatRangeStart: number;
  repeatRangeEnd: number;
  totalAyahs: number;
  onUpdatePrefs: (patch: Partial<QuranReaderPreferences>) => void;
  onResetDisplayPrefs: () => void;
  onChangeRepeatRange: (start: number, end: number) => void;
  onClearHighlights: () => void;
  onOpenBookmarksSection: () => void;
  onOpenFullMushaf: () => void;
  onOpenNotesModal: () => void;
  onShareSurah: () => void;
  onOpenHelpModal: () => void;
  onNavigatePublic?: (route: PublicRoute) => void;
}

export const QuranThreeDotMenu: React.FC<QuranThreeDotMenuProps> = ({
  open,
  onClose,
  theme,
  prefs,
  repeatRangeStart,
  repeatRangeEnd,
  totalAyahs,
  onUpdatePrefs,
  onResetDisplayPrefs,
  onChangeRepeatRange,
  onClearHighlights,
  onOpenBookmarksSection,
  onOpenFullMushaf,
  onOpenNotesModal,
  onShareSurah,
  onOpenHelpModal,
  onNavigatePublic,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Quran Reader Settings Menu"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={`relative z-10 flex h-[100dvh] w-full max-w-[min(400px,94vw)] flex-col border-l pt-safe pb-safe ${theme.cardBorder} ${theme.shellBg} shadow-2xl`}
      >
        <div className={`flex items-center justify-between border-b px-4 py-3.5 ${theme.cardBorder}`}>
          <div className="flex items-center gap-2">
            <Sliders className={`h-4 w-4 ${theme.goldText}`} />
            <h2 className="font-display text-sm font-bold">Reader Controls & Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings menu"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* Quick Full Mushaf Page View Mode */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullMushaf();
            }}
            className="w-full flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/60 bg-emerald-600/15 px-3.5 py-3 text-left hover:bg-emerald-600/25 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
                <BookOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  Full Mushaf Page View
                </div>
                <div className={`text-[11px] truncate ${theme.textMuted}`}>
                  Authentic 15-Line IndoPak Mushaf · 610 Pages
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white">
              Open
            </span>
          </button>

          {/* 1. READING SETTINGS */}
          <section className={`rounded-2xl border p-3.5 space-y-3 ${theme.cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.goldText}`}>
                1. Reading Settings
              </h3>
              <button
                type="button"
                onClick={onResetDisplayPrefs}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${theme.pillBg}`}
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>

            {/* Arabic Font Size */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Arabic Font Size</span>
                <span className="font-mono font-bold">{prefs.arabicFontSize}px</span>
              </div>
              <input
                type="range"
                aria-label="Arabic Font Size"
                min={18}
                max={64}
                step={2}
                value={prefs.arabicFontSize}
                onChange={(e) => onUpdatePrefs({ arabicFontSize: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>

            {/* Translation Font Size */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Translation Font Size</span>
                <span className="font-mono font-bold">{prefs.translationFontSize}px</span>
              </div>
              <input
                type="range"
                aria-label="Translation Font Size"
                min={12}
                max={28}
                step={1}
                value={prefs.translationFontSize}
                onChange={(e) => onUpdatePrefs({ translationFontSize: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>

            {/* Screen Zoom */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Screen Zoom</span>
                <span className="font-mono font-bold">{prefs.screenZoom.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                aria-label="Screen Zoom"
                min={0.8}
                max={2.2}
                step={0.1}
                value={prefs.screenZoom}
                onChange={(e) => onUpdatePrefs({ screenZoom: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>

            {/* Ayah Card Width + Expand/Collapse */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span>Reading Area Width ({prefs.cardWidthPct}%)</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePrefs({ cardWidthPct: prefs.cardWidthPct >= 98 ? 78 : 100 })
                  }
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${theme.pillBg}`}
                >
                  {prefs.cardWidthPct >= 98 ? (
                    <>
                      <Minimize2 className="h-3 w-3" /> Collapse
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3 w-3" /> Expand
                    </>
                  )}
                </button>
              </div>
              <input
                type="range"
                aria-label="Reading Area Width"
                min={55}
                max={100}
                step={2}
                value={prefs.cardWidthPct}
                onChange={(e) => onUpdatePrefs({ cardWidthPct: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>

            {/* Line Spacing & Ayah Spacing */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Line Spacing</span>
                  <span className="font-mono">{prefs.lineSpacing.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  aria-label="Line Spacing"
                  min={1.5}
                  max={3.0}
                  step={0.05}
                  value={prefs.lineSpacing}
                  onChange={(e) => onUpdatePrefs({ lineSpacing: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Ayah Gap</span>
                  <span className="font-mono">{prefs.ayahSpacing}px</span>
                </div>
                <input
                  type="range"
                  aria-label="Ayah Spacing"
                  min={8}
                  max={36}
                  step={2}
                  value={prefs.ayahSpacing}
                  onChange={(e) => onUpdatePrefs({ ayahSpacing: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>

            {/* Alignment */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs">Arabic Alignment</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ textAlign: 'right' })}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    prefs.textAlign === 'right'
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : theme.pillBg
                  }`}
                >
                  <AlignRight className="h-3.5 w-3.5" /> Right
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ textAlign: 'center' })}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    prefs.textAlign === 'center'
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : theme.pillBg
                  }`}
                >
                  <AlignCenter className="h-3.5 w-3.5" /> Center
                </button>
              </div>
            </div>

            {/* Reading Layout Presets */}
            <div>
              <span className="block text-xs mb-1.5">Reading Layout Preset</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['comfortable', 'Comfortable'],
                    ['compact', 'Compact'],
                    ['full', 'Full-Width'],
                    ['centered', 'Centered'],
                  ] as [ReadingLayoutPreset, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdatePrefs(getLayoutPresetPatch(id))}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      prefs.readingLayout === id
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : theme.pillBg
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2. LANGUAGE & TRANSLATION */}
          <section className={`rounded-2xl border p-3.5 space-y-3 ${theme.cardBg}`}>
            <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.goldText}`}>
              2. Language & Translation
            </h3>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Show Translation</span>
              <input
                type="checkbox"
                checked={prefs.showTranslation}
                onChange={(e) => onUpdatePrefs({ showTranslation: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <div>
              <span className="block text-xs mb-1">Translation Mode</span>
              <select
                aria-label="Translation Mode"
                value={prefs.translationMode}
                onChange={(e) =>
                  onUpdatePrefs({
                    translationMode: e.target.value as TranslationMode,
                    showTranslation: e.target.value !== 'none',
                  })
                }
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${theme.inputBg}`}
              >
                <option value="english">English</option>
                <option value="urdu">Urdu (اردو)</option>
                <option value="both">English & Urdu</option>
                <option value="none">Hide Translation</option>
              </select>
            </div>

            <div>
              <span className="block text-xs mb-1">English Translation</span>
              <select
                aria-label="English Translation Edition"
                value={prefs.enEdition}
                onChange={(e) => onUpdatePrefs({ enEdition: e.target.value })}
                className={`w-full rounded-xl border px-3 py-2 text-xs ${theme.inputBg}`}
              >
                {ENGLISH_EDITIONS.map((ed) => (
                  <option key={ed.id} value={ed.id}>
                    {ed.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs mb-1">Urdu Translation</span>
              <select
                aria-label="Urdu Translation Edition"
                value={prefs.urEdition}
                onChange={(e) => onUpdatePrefs({ urEdition: e.target.value })}
                className={`w-full rounded-xl border px-3 py-2 text-xs ${theme.inputBg}`}
              >
                {URDU_EDITIONS.map((ed) => (
                  <option key={ed.id} value={ed.id}>
                    {ed.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* 3. QURAN DISPLAY */}
          <section className={`rounded-2xl border p-3.5 space-y-3 ${theme.cardBg}`}>
            <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.goldText}`}>
              3. Quran Display
            </h3>

            <div>
              <span className="block text-xs mb-1.5">Arabic Script</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['indopak', 'uthmani'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => onUpdatePrefs({ script: sc })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      prefs.script === sc
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : theme.pillBg
                    }`}
                  >
                    {sc === 'indopak' ? 'IndoPak Nastaleeq' : 'Uthmani Script'}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Show Arabic Text</span>
              <input
                type="checkbox"
                checked={prefs.showArabic}
                onChange={(e) => onUpdatePrefs({ showArabic: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Show Ayah Numbers & Badges</span>
              <input
                type="checkbox"
                checked={prefs.showAyahNumbers}
                onChange={(e) => onUpdatePrefs({ showAyahNumbers: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <div>
              <span className="block text-xs mb-1.5">Reading Theme</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['emerald-dark', 'Emerald Dark'],
                    ['emerald-light', 'Light Ivory'],
                    ['sepia', 'Warm Sepia'],
                  ] as [ReadingThemeMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdatePrefs({ readingTheme: mode })}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                      prefs.readingTheme === mode
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : theme.pillBg
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 4. AUDIO & HIGHLIGHTING SETTINGS */}
          <section className={`rounded-2xl border p-3.5 space-y-3 ${theme.cardBg}`}>
            <div className="flex items-center gap-2">
              <Volume2 className={`h-4 w-4 ${theme.goldText}`} />
              <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.goldText}`}>
                4. Audio & Highlighting
              </h3>
            </div>

            <div>
              <span className="block text-xs mb-1">Reciter</span>
              <select
                aria-label="Reciter in Menu"
                value={prefs.reciter}
                onChange={(e) => onUpdatePrefs({ reciter: e.target.value })}
                className={`w-full rounded-xl border px-3 py-2 text-xs ${theme.inputBg}`}
              >
                {QURAN_RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[11px] mb-1">Playback Speed</span>
                <select
                  value={prefs.playbackSpeed}
                  onChange={(e) => onUpdatePrefs({ playbackSpeed: Number(e.target.value) })}
                  className={`w-full rounded-lg border px-2 py-1.5 text-xs ${theme.inputBg}`}
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1x (Normal)</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                </select>
              </div>
              <div>
                <span className="block text-[11px] mb-1">Repeat Mode</span>
                <select
                  value={prefs.repeatMode}
                  onChange={(e) =>
                    onUpdatePrefs({ repeatMode: e.target.value as RepeatAudioMode })
                  }
                  className={`w-full rounded-lg border px-2 py-1.5 text-xs ${theme.inputBg}`}
                >
                  <option value="off">Off</option>
                  <option value="ayah">Current Ayah</option>
                  <option value="range">Selected Range</option>
                  <option value="surah">Entire Surah</option>
                </select>
              </div>
            </div>

            {prefs.repeatMode === 'range' && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-emerald-500/30 p-2">
                <label className="text-[11px]">
                  From Ayah
                  <input
                    type="number"
                    min={1}
                    max={totalAyahs}
                    value={repeatRangeStart}
                    onChange={(e) =>
                      onChangeRepeatRange(
                        Math.min(totalAyahs, Math.max(1, Number(e.target.value) || 1)),
                        repeatRangeEnd
                      )
                    }
                    className={`mt-1 w-full rounded border px-2 py-1 text-xs ${theme.inputBg}`}
                  />
                </label>
                <label className="text-[11px]">
                  To Ayah
                  <input
                    type="number"
                    min={1}
                    max={totalAyahs}
                    value={repeatRangeEnd}
                    onChange={(e) =>
                      onChangeRepeatRange(
                        repeatRangeStart,
                        Math.min(totalAyahs, Math.max(1, Number(e.target.value) || 1))
                      )
                    }
                    className={`mt-1 w-full rounded border px-2 py-1 text-xs ${theme.inputBg}`}
                  />
                </label>
              </div>
            )}

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Auto-play Next Ayah</span>
              <input
                type="checkbox"
                checked={prefs.autoPlayNext}
                onChange={(e) => onUpdatePrefs({ autoPlayNext: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Live Blue/Green Ayah Highlighting</span>
              <input
                type="checkbox"
                checked={prefs.highlightingEnabled}
                onChange={(e) => onUpdatePrefs({ highlightingEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Auto-scroll Active Ayah</span>
              <input
                type="checkbox"
                checked={prefs.autoScrollHighlight}
                onChange={(e) => onUpdatePrefs({ autoScrollHighlight: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Retain Green Completed Highlights on Replay</span>
              <input
                type="checkbox"
                checked={prefs.retainCompletedOnReplay}
                onChange={(e) => onUpdatePrefs({ retainCompletedOnReplay: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <button
              type="button"
              onClick={onClearHighlights}
              title="Clear active blue and completed green playback highlights"
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${theme.pillBg} hover:border-blue-400`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Clear Highlights
            </button>
          </section>

          {/* 5. OTHER ACTIONS */}
          <section className={`rounded-2xl border p-3.5 space-y-2 ${theme.cardBg}`}>
            <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.goldText}`}>
              5. Other Actions
            </h3>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBookmarksSection();
              }}
              className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${theme.cardInnerBg}`}
            >
              <BookMarked className="h-4 w-4 text-emerald-400" /> Manage Bookmarks & Collections
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNotesModal();
              }}
              className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${theme.cardInnerBg}`}
            >
              <FileText className="h-4 w-4 text-emerald-400" /> Open Personal Study Notes
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onShareSurah();
              }}
              className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${theme.cardInnerBg}`}
            >
              <Share2 className="h-4 w-4 text-emerald-400" /> Share Current Surah / Ayah
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHelpModal();
              }}
              className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${theme.cardInnerBg}`}
            >
              <HelpCircle className="h-4 w-4 text-emerald-400" /> Help & Reader Guide
            </button>

            {onNavigatePublic && (
              <div className="pt-2 border-t border-emerald-500/20 flex flex-wrap gap-1.5">
                {(
                  [
                    ['contact', 'Contact Support'],
                    ['privacy', 'Privacy'],
                    ['terms', 'Terms'],
                    ['about', 'About Academy'],
                  ] as [PublicRoute, string][]
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigatePublic(r);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${theme.pillBg}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
