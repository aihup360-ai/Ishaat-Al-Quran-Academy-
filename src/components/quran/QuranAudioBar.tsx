import React, { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  QURAN_RECITERS,
  type RepeatAudioMode,
  clampPlaybackSpeed,
} from '../../shared/quranMetadata';
import type { QuranThemeClasses } from './QuranTypes';

interface QuranAudioBarProps {
  theme: QuranThemeClasses;
  surahName: string;
  surahNumber: number;
  activeAyahNumber: number;
  totalAyahs: number;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackSpeed: number;
  repeatMode: RepeatAudioMode;
  autoPlayNext: boolean;
  reciter: string;
  onTogglePlay: () => void;
  onStop: () => void;
  onPrevAyah: () => void;
  onNextAyah: () => void;
  onSeek: (timeSeconds: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onSpeedChange: (speed: number) => void;
  onCycleRepeat: () => void;
  onToggleAutoPlayNext: () => void;
  onReciterChange: (reciterId: string) => void;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const QuranAudioBar: React.FC<QuranAudioBarProps> = ({
  theme,
  surahName,
  surahNumber,
  activeAyahNumber,
  totalAyahs,
  isPlaying,
  isLoadingAudio,
  audioError,
  currentTime,
  duration,
  volume,
  muted,
  playbackSpeed,
  repeatMode,
  autoPlayNext,
  reciter,
  onTogglePlay,
  onStop,
  onPrevAyah,
  onNextAyah,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onSpeedChange,
  onCycleRepeat,
  onToggleAutoPlayNext,
  onReciterChange,
}) => {
  // Independent collapsible state for Panel 2 (Advanced Audio Settings) across ALL screen sizes
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const repeatLabel =
    repeatMode === 'ayah'
      ? 'Repeat Ayah'
      : repeatMode === 'range'
        ? 'Repeat Range'
        : repeatMode === 'surah'
          ? 'Repeat Surah'
          : 'Repeat Off';

  const statusText = audioError
    ? audioError
    : isLoadingAudio
      ? 'Loading audio...'
      : isPlaying
        ? 'Reciting live'
        : 'Paused';

  const activeReciterLabel =
    QURAN_RECITERS.find((r) => r.id === reciter)?.label || 'Mishary Alafasy';

  return (
    <section
      aria-label="Quran Audio Player"
      className={`shrink-0 z-30 border-t px-2.5 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:pt-2 sm:pb-2.5 ${theme.headerBg} backdrop-blur-md shadow-[0_-6px_20px_rgba(0,0,0,0.22)]`}
    >
      <div className="mx-auto max-w-[1200px] space-y-1.5">
        {/* Second Independent Arrow Toggle directly ABOVE the Advanced Audio Settings panel */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            aria-expanded={advancedOpen}
            aria-controls="quran-advanced-audio-panel"
            aria-label={
              advancedOpen
                ? 'Collapse advanced audio settings'
                : 'Expand advanced audio settings'
            }
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
              advancedOpen
                ? 'border-emerald-400 bg-emerald-600/25 text-emerald-200'
                : `${theme.pillBg} hover:border-emerald-400`
            }`}
          >
            <SlidersHorizontal className="h-3 w-3 shrink-0" />
            <span>Audio Settings</span>
            <span className={`hidden sm:inline ${theme.textMuted}`}>
              · {activeReciterLabel} · {Number(playbackSpeed.toFixed(2))}x
            </span>
            {advancedOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>
        </div>

        {/* Panel 2: Collapsible Advanced Audio Settings ABOVE Main Audio Player */}
        {advancedOpen && (
          <div
            id="quran-advanced-audio-panel"
            data-testid="advanced-audio-panel"
            className={`rounded-xl border p-2.5 sm:p-3 space-y-2 transition-all ${theme.cardInnerBg}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Playback Speed Adjustment (- / + and value) */}
              <div
                className={`inline-flex h-9 items-center gap-0.5 rounded-lg border px-1 ${theme.cardBg}`}
              >
                <button
                  type="button"
                  aria-label="Decrease audio playback speed"
                  onClick={() => onSpeedChange(clampPlaybackSpeed(playbackSpeed - 0.25))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[44px] text-center font-mono text-xs font-bold">
                  {Number(playbackSpeed.toFixed(2))}x
                </span>
                <button
                  type="button"
                  aria-label="Increase audio playback speed"
                  onClick={() => onSpeedChange(clampPlaybackSpeed(playbackSpeed + 0.25))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Reciter Dropdown */}
              <select
                aria-label="Select Quran reciter"
                value={reciter}
                onChange={(e) => onReciterChange(e.target.value)}
                className={`h-9 min-w-[160px] flex-1 rounded-lg border px-2.5 text-xs font-semibold outline-none ${theme.inputBg}`}
              >
                {QURAN_RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop recitation"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
                >
                  <Square className="h-3 w-3" /> Stop
                </button>

                <button
                  type="button"
                  onClick={onToggleAutoPlayNext}
                  aria-pressed={autoPlayNext}
                  className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold ${
                    autoPlayNext
                      ? 'border-emerald-500/70 bg-emerald-600/20 text-emerald-300'
                      : theme.pillBg
                  }`}
                >
                  Auto-Next: {autoPlayNext ? 'On' : 'Off'}
                </button>
              </div>

              {/* Sound / Mute + Volume Control */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${theme.pillBg}`}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  <span>{muted ? 'Muted' : 'Sound'}</span>
                </button>
                <input
                  type="range"
                  aria-label="Audio volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="h-1.5 w-20 sm:w-24 cursor-pointer accent-emerald-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* ALWAYS VISIBLE Main Audio Player: Play/Pause, Surah/Ayah, Prev, Next, Repeat, Timeline & Time */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause recitation' : 'Play recitation'}
                className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md hover:bg-emerald-400 transition-colors"
              >
                {isLoadingAudio ? (
                  <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <Play className="h-4 w-4 sm:h-5 sm:w-5 ml-0.5" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="text-xs sm:text-sm font-bold truncate">
                  {surahName} · Ayah {activeAyahNumber} of {totalAyahs}
                  <span className={`hidden sm:inline ml-1.5 text-xs font-normal ${theme.textMuted}`}>
                    ({surahNumber}:{activeAyahNumber})
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] truncate">
                  {audioError ? (
                    <span className="inline-flex items-center gap-1 text-amber-400 truncate">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span className="truncate">{statusText}</span>
                    </span>
                  ) : (
                    <span className={isPlaying ? 'text-blue-400 font-semibold' : theme.textMuted}>
                      {statusText}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Always-Visible Primary Transport: Prev Ayah, Next Ayah, Repeat */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onPrevAyah}
                aria-label="Previous Ayah"
                title="Previous Ayah"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${theme.pillBg} hover:border-emerald-400`}
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNextAyah}
                aria-label="Next Ayah"
                title="Next Ayah"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${theme.pillBg} hover:border-emerald-400`}
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Cycle repeat mode (${repeatLabel})`}
                title={repeatLabel}
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2 sm:px-2.5 text-xs font-semibold ${
                  repeatMode !== 'off'
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : theme.pillBg
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{repeatLabel}</span>
              </button>
            </div>
          </div>

          {/* Always-Visible Seek Progress Timeline + Current Time / Total Duration */}
          <div className="flex items-center gap-2">
            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums ${theme.textMuted}`}>
              {formatSeconds(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek recitation progress"
              min={0}
              max={duration > 0 ? duration : 1}
              step={0.1}
              value={Math.min(currentTime, duration > 0 ? duration : 1)}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="h-1.5 flex-1 min-w-0 cursor-pointer accent-emerald-500"
            />
            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums ${theme.textMuted}`}>
              {formatSeconds(duration)}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
