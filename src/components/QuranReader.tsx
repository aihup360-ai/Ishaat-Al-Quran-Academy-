import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  MoreVertical,
  MoveHorizontal,
  NotebookPen,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  Share2,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { apiRequest } from '../api';
import {
  ALL_114_SURAHS,
  DEFAULT_QURAN_PREFERENCES,
  MUSHAF_TOTAL_PAGES,
  type AudioHighlightState,
  type QuranReaderPreferences,
  type RepeatAudioMode,
  type SurahMeta,
  type TranslationMode,
  beginAyahHighlight,
  clampArabicFontSize,
  clampCardWidthPct,
  clampMushafPage,
  completeActiveAyahHighlight,
  getVerseHighlightStatus,
  mergeQuranPreferences,
  parseSurahAyahJump,
} from '../shared/quranMetadata';
import type { AuthUser } from '../shared/types';
import type { PublicRoute } from './NavbarAndFooter';
import { QuranAudioBar } from './quran/QuranAudioBar';
import { MushafControlsBar } from './quran/MushafControlsBar';
import { QuranDrawer } from './quran/QuranDrawer';
import { QuranFullMushafView } from './quran/QuranFullMushafView';
import { QuranHome } from './quran/QuranHome';
import { BooksPdfModal, ReaderHelpModal, StudyNotesModal } from './quran/QuranModals';
import { QuranMushafView } from './quran/QuranMushafView';
import { QuranThreeDotMenu } from './quran/QuranThreeDotMenu';
import {
  type AyahItem,
  type BookmarkRecord,
  type CollectionRecord,
  type MushafBookmarkRecord,
  type MushafPagePayload,
  type NoteRecord,
  type QuranBookItem,
  type QuranViewMode,
  type ReadingHistoryRecord,
  type RecentReadRecord,
  type SurahPayload,
  getQuranThemeClasses,
} from './quran/QuranTypes';

interface QuranReaderProps {
  user: AuthUser | null;
  onRequireLogin: () => void;
  onExit?: () => void;
  onNavigatePublic?: (route: PublicRoute) => void;
}

const LOCAL_PREFS_KEY = 'iqa_quran_reader_prefs_v1';
const GUEST_MUSHAF_HINT_KEY = 'iqa_mushaf_hint_dismissed_guest_v1';
const getUserMushafHintKey = (userId: number) => `iqa_mushaf_hint_dismissed_user_${userId}`;

export const QuranReader: React.FC<QuranReaderProps> = ({
  user,
  onRequireLogin,
  onExit,
  onNavigatePublic,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);
  const ayahRefs = useRef<Record<string, HTMLElement | null>>({});

  const pendingAutoPlayMushafRef = useRef(false);

  const [viewMode, setViewMode] = useState<QuranViewMode>('home');
  const [previousViewMode, setPreviousViewMode] =
    useState<Exclude<QuranViewMode, 'full-mushaf'>>('surah');
  // Independent collapsible states for top reading controls
  const [controlsPanelOpen, setControlsPanelOpen] = useState(false);
  const [mushafControlsOpen, setMushafControlsOpen] = useState(false);
  const [guestMushafHintDismissed, setGuestMushafHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MUSHAF_HINT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [syncedPrefsUserId, setSyncedPrefsUserId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState<{
    surahNumber: number;
    ayahNumber: number;
    text: string;
  } | null>(null);
  const [booksModalOpen, setBooksModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [prefs, setPrefs] = useState<QuranReaderPreferences>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREFS_KEY);
      if (!saved) return DEFAULT_QURAN_PREFERENCES;
      const merged = mergeQuranPreferences(JSON.parse(saved));
      // Never inherit per-user mushafReciteHintDismissed from shared device display prefs
      return { ...merged, mushafReciteHintDismissed: false };
    } catch {
      return DEFAULT_QURAN_PREFERENCES;
    }
  });

  const theme = useMemo(() => getQuranThemeClasses(prefs.readingTheme), [prefs.readingTheme]);

  // Catalogs & User Data
  const [surahs, setSurahs] = useState<SurahMeta[]>(ALL_114_SURAHS);
  const [books, setBooks] = useState<QuranBookItem[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [mushafBookmarks, setMushafBookmarks] = useState<MushafBookmarkRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [history, setHistory] = useState<ReadingHistoryRecord | null>(null);
  const [recentReads, setRecentReads] = useState<RecentReadRecord[]>([]);

  // Active Surah & Mushaf State
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [selectedAyahNumber, setSelectedAyahNumber] = useState<number>(1);
  const [ayahJumpInput, setAyahJumpInput] = useState<string>('');
  const [surahData, setSurahData] = useState<SurahPayload | null>(null);
  const [loadingSurah, setLoadingSurah] = useState(false);
  const [surahError, setSurahError] = useState<string | null>(null);

  const [mushafPage, setMushafPage] = useState<number>(1);
  const [mushafZoom, setMushafZoom] = useState<number>(1.0);
  const [mushafData, setMushafData] = useState<MushafPagePayload | null>(null);
  const [loadingMushaf, setLoadingMushaf] = useState(false);
  const [mushafError, setMushafError] = useState<string | null>(null);

  // Audio & Highlight State
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [repeatRangeStart, setRepeatRangeStart] = useState(1);
  const [repeatRangeEnd, setRepeatRangeEnd] = useState(6);

  const [highlightState, setHighlightState] = useState<AudioHighlightState>({
    activeVerseKey: null,
    completedVerseKeys: [],
  });
  const [toast, setToast] = useState<string | null>(null);
  const [activeCollectionPickerKey, setActiveCollectionPickerKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  // Sync fullscreen status
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Fullscreen unavailable in this browser window.');
    }
  }

  // Persist Preferences (strictly isolating mushafReciteHintDismissed from shared localStorage)
  const updatePrefs = useCallback(
    (patch: Partial<QuranReaderPreferences>) => {
      setPrefs((prev) => {
        const next = mergeQuranPreferences({ ...prev, ...patch });
        try {
          const localCopy = { ...next, mushafReciteHintDismissed: false };
          localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(localCopy));
        } catch {
          // ignore
        }
        if (user) {
          if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
          prefsSaveTimerRef.current = window.setTimeout(() => {
            void apiRequest('/api/quran/preferences', {
              method: 'PATCH',
              body: JSON.stringify(patch),
            }).catch(() => {});
          }, 350);
        }
        return next;
      });
    },
    [user]
  );

  const dismissMushafReciteHint = useCallback(() => {
    if (user) {
      setPrefs((prev) => ({ ...prev, mushafReciteHintDismissed: true }));
      try {
        localStorage.setItem(getUserMushafHintKey(user.id), '1');
      } catch {
        // ignore
      }
      void apiRequest('/api/quran/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ mushafReciteHintDismissed: true }),
      }).catch(() => {});
    } else {
      setGuestMushafHintDismissed(true);
      try {
        localStorage.setItem(GUEST_MUSHAF_HINT_KEY, '1');
      } catch {
        // ignore
      }
    }
  }, [user]);

  const resetDisplayPrefs = useCallback(() => {
    updatePrefs({
      arabicFontSize: DEFAULT_QURAN_PREFERENCES.arabicFontSize,
      translationFontSize: DEFAULT_QURAN_PREFERENCES.translationFontSize,
      screenZoom: DEFAULT_QURAN_PREFERENCES.screenZoom,
      cardWidthPct: DEFAULT_QURAN_PREFERENCES.cardWidthPct,
      lineSpacing: DEFAULT_QURAN_PREFERENCES.lineSpacing,
      ayahSpacing: DEFAULT_QURAN_PREFERENCES.ayahSpacing,
      textAlign: DEFAULT_QURAN_PREFERENCES.textAlign,
      readingLayout: DEFAULT_QURAN_PREFERENCES.readingLayout,
      showArabic: true,
      showTranslation: true,
      showAyahNumbers: true,
    });
    showToast('Display settings reset to defaults.');
  }, [updatePrefs, showToast]);

  // Initial Catalogs + Books
  useEffect(() => {
    void apiRequest<{ surahs: SurahMeta[] }>('/api/quran/surahs')
      .then((res) => {
        if (Array.isArray(res.surahs) && res.surahs.length === 114) {
          setSurahs(res.surahs);
        }
      })
      .catch(() => {});

    void apiRequest<{ books: QuranBookItem[] }>('/api/quran/books')
      .then((res) => {
        if (Array.isArray(res.books)) setBooks(res.books);
      })
      .catch(() => {});
  }, []);

  // Load User Data when signed in (reset user-scoped state cleanly on logout/account switch)
  const refreshUserData = useCallback(async () => {
    if (prefsSaveTimerRef.current) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    if (!user) {
      setSyncedPrefsUserId(null);
      setPrefs((prev) => ({ ...prev, mushafReciteHintDismissed: false }));
      setBookmarks([]);
      setCollections([]);
      setMushafBookmarks([]);
      setNotes([]);
      setHistory(null);
      setRecentReads([]);
      return;
    }
    try {
      const data = await apiRequest<{
        bookmarks: BookmarkRecord[];
        collections: CollectionRecord[];
        mushafBookmarks: MushafBookmarkRecord[];
        notes: NoteRecord[];
        history: ReadingHistoryRecord | null;
        recentReads: RecentReadRecord[];
        preferences?: QuranReaderPreferences;
      }>('/api/quran/user-data');
      setBookmarks(data.bookmarks || []);
      setCollections(data.collections || []);
      setMushafBookmarks(data.mushafBookmarks || []);
      setNotes(data.notes || []);
      setHistory(data.history || null);
      setRecentReads(data.recentReads || []);
      if (data.history?.last_mushaf_page) {
        setMushafPage(clampMushafPage(data.history.last_mushaf_page));
      }
      if (data.preferences) {
        const merged = mergeQuranPreferences(data.preferences);
        setPrefs(merged);
        try {
          if (merged.mushafReciteHintDismissed) {
            localStorage.setItem(getUserMushafHintKey(user.id), '1');
          } else {
            localStorage.removeItem(getUserMushafHintKey(user.id));
          }
        } catch {
          // ignore
        }
      }
      setSyncedPrefsUserId(user.id);
    } catch {
      try {
        const cachedDismissed = localStorage.getItem(getUserMushafHintKey(user.id)) === '1';
        setPrefs((prev) => ({ ...prev, mushafReciteHintDismissed: cachedDismissed }));
      } catch {
        // ignore
      }
      setSyncedPrefsUserId(user.id);
    }
  }, [user]);

  useEffect(() => {
    void refreshUserData();
  }, [refreshUserData]);

  // Save Reading History
  const persistHistory = useCallback(
    async (
      sNum: number,
      aNum: number,
      pageNum?: number,
      skipRecent = false,
      explicitMushafPage?: number
    ) => {
      if (!user) return;
      try {
        await apiRequest('/api/quran/history', {
          method: 'POST',
          body: JSON.stringify({
            surahNumber: sNum,
            ayahNumber: aNum,
            pageNumber: pageNum,
            lastMushafPage: explicitMushafPage,
            scriptMode: prefs.script,
            skipRecent,
          }),
        });
        await refreshUserData();
      } catch {
        // ignore
      }
    },
    [user, prefs.script, refreshUserData]
  );

  // Load Active Surah Data whenever needed
  useEffect(() => {
    let cancelled = false;
    setLoadingSurah(true);
    setSurahError(null);
    const params = new URLSearchParams({
      reciter: prefs.reciter,
      script: prefs.script,
      enEdition: prefs.enEdition,
      urEdition: prefs.urEdition,
    });
    apiRequest<SurahPayload>(`/api/quran/surah/${selectedSurah}?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setSurahData(res);
          setRepeatRangeEnd(res.surah.ayahCount || 6);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSurahError((err as Error).message || 'Could not load Surah.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSurah(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSurah, prefs.reciter, prefs.script, prefs.enEdition, prefs.urEdition]);

  // Load Active Mushaf Page Data when in Mushaf Page View or Full Mushaf Page View
  useEffect(() => {
    if (viewMode !== 'mushaf' && viewMode !== 'full-mushaf') return;
    let cancelled = false;
    setLoadingMushaf(true);
    setMushafError(null);
    apiRequest<MushafPagePayload>(
      `/api/quran/mushaf/page/${mushafPage}?reciter=${encodeURIComponent(prefs.reciter)}`
    )
      .then((res) => {
        if (!cancelled) setMushafData(res);
      })
      .catch((err) => {
        if (!cancelled) setMushafError((err as Error).message || 'Unable to load Mushaf page.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMushaf(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, mushafPage, prefs.reciter]);

  // Auto-scroll active Ayah
  useEffect(() => {
    if (!prefs.autoScrollHighlight || !highlightState.activeVerseKey || viewMode !== 'surah') {
      return;
    }
    const el = ayahRefs.current[highlightState.activeVerseKey];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightState.activeVerseKey, prefs.autoScrollHighlight, viewMode]);

  // Helper: Open Surah at Ayah
  const openSurahAtAyah = useCallback(
    (sNum: number, aNum = 1) => {
      const clampedSurah = Math.min(114, Math.max(1, sNum));
      const maxAyah = ALL_114_SURAHS[clampedSurah - 1]?.numberOfAyahs || 286;
      const clampedAyah = Math.min(maxAyah, Math.max(1, aNum));
      setSelectedSurah(clampedSurah);
      setSelectedAyahNumber(clampedAyah);
      setRepeatRangeStart(1);
      setRepeatRangeEnd(maxAyah);
      setViewMode('surah');
      void persistHistory(clampedSurah, clampedAyah);
      window.setTimeout(() => {
        const el = ayahRefs.current[`${clampedSurah}:${clampedAyah}`];
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 280);
    },
    [persistHistory]
  );

  // Helper: Open Mushaf at Page
  const openMushafAtPage = useCallback(
    (page: number) => {
      const clamped = clampMushafPage(page);
      setMushafPage(clamped);
      setViewMode('mushaf');
      void persistHistory(selectedSurah, selectedAyahNumber, clamped, true, clamped);
    },
    [persistHistory, selectedSurah, selectedAyahNumber]
  );

  // Helper: Open Full Mushaf Page View while remembering the previous reading view
  const openFullMushafAtPage = useCallback(
    (explicitPage?: number) => {
      if (viewMode !== 'full-mushaf') {
        setPreviousViewMode(viewMode);
      }
      let targetPage = explicitPage ?? mushafPage;
      if (explicitPage === undefined && viewMode === 'surah' && surahData?.ayahs?.length) {
        const activeAyah = surahData.ayahs.find(
          (a) => a.numberInSurah === selectedAyahNumber
        );
        if (activeAyah?.indopakPage || activeAyah?.page) {
          targetPage = activeAyah.indopakPage || activeAyah.page;
        }
      }
      const clamped = clampMushafPage(targetPage);
      setMushafPage(clamped);
      setViewMode('full-mushaf');
      void persistHistory(selectedSurah, selectedAyahNumber, clamped, true, clamped);
    },
    [viewMode, mushafPage, surahData, selectedSurah, selectedAyahNumber, persistHistory]
  );

  // Play specific Ayah URL + Set Blue/Green Highlighting
  const startAudioUrl = useCallback(
    async (verseKey: string, audioUrl: string) => {
      const el = audioRef.current;
      if (!el) return;
      const [sNum, aNum] = verseKey.split(':').map(Number);
      if (sNum && aNum) {
        setSelectedSurah(sNum);
        setSelectedAyahNumber(aNum);
      }

      setHighlightState((prev) =>
        beginAyahHighlight(prev, verseKey, prefs.retainCompletedOnReplay)
      );
      setAudioError(null);

      if (!audioUrl) {
        setIsPlaying(false);
        setAudioError(`Audio unavailable for ${verseKey}.`);
        return;
      }

      try {
        setIsLoadingAudio(true);
        if (el.src !== audioUrl) {
          el.src = audioUrl;
          el.load();
        }
        el.playbackRate = prefs.playbackSpeed;
        el.volume = muted ? 0 : volume;
        await el.play();
        setIsPlaying(true);
        void persistHistory(sNum || selectedSurah, aNum || selectedAyahNumber);
      } catch {
        setIsPlaying(false);
        setAudioError('Playback paused or blocked. Tap Play to listen.');
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [prefs.retainCompletedOnReplay, prefs.playbackSpeed, muted, volume, persistHistory, selectedSurah, selectedAyahNumber]
  );

  const playAyahInSurah = useCallback(
    (ayah: AyahItem) => {
      const vk = `${selectedSurah}:${ayah.numberInSurah}`;
      if (highlightState.activeVerseKey === vk && isPlaying && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
        return;
      }
      if (highlightState.activeVerseKey === vk && !isPlaying && audioRef.current?.src) {
        void audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
        return;
      }
      void startAudioUrl(vk, ayah.audio);
    },
    [selectedSurah, highlightState.activeVerseKey, isPlaying, startAudioUrl]
  );

  const playVerseFromMushaf = useCallback(
    (verseKey: string) => {
      const url = mushafData?.audioByVerse?.[verseKey] || '';
      if (highlightState.activeVerseKey === verseKey && isPlaying && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
        return;
      }
      void startAudioUrl(verseKey, url);
    },
    [mushafData, highlightState.activeVerseKey, isPlaying, startAudioUrl]
  );

  const handleTogglePlayBar = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    if (el.src && highlightState.activeVerseKey) {
      void el.play().then(() => setIsPlaying(true)).catch(() => {});
      return;
    }
    if ((viewMode === 'mushaf' || viewMode === 'full-mushaf') && mushafData?.verseKeys?.length) {
      const targetVk =
        highlightState.activeVerseKey ||
        mushafData.verseKeys[0];
      playVerseFromMushaf(targetVk);
      return;
    }
    if (surahData?.ayahs?.length) {
      const targetAyah =
        surahData.ayahs.find((a) => a.numberInSurah === selectedAyahNumber) ||
        surahData.ayahs[0];
      void startAudioUrl(`${selectedSurah}:${targetAyah.numberInSurah}`, targetAyah.audio);
    }
  }, [
    isPlaying,
    highlightState.activeVerseKey,
    viewMode,
    mushafData,
    surahData,
    selectedAyahNumber,
    selectedSurah,
    playVerseFromMushaf,
    startAudioUrl,
  ]);

  // If Full Mushaf auto-advanced to next page on audio end, start reciting its first Ayah once loaded
  useEffect(() => {
    if (
      viewMode === 'full-mushaf' &&
      pendingAutoPlayMushafRef.current &&
      mushafData &&
      mushafData.pageNumber === mushafPage &&
      mushafData.verseKeys?.length
    ) {
      pendingAutoPlayMushafRef.current = false;
      const firstVk = mushafData.verseKeys[0];
      void startAudioUrl(firstVk, mushafData.audioByVerse?.[firstVk] || '');
    }
  }, [viewMode, mushafPage, mushafData, startAudioUrl]);

  const handleStopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    pendingAutoPlayMushafRef.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setHighlightState((prev) =>
      completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
    );
  }, [prefs.retainCompletedOnReplay]);

  const handleAdvanceAyah = useCallback(
    (delta: -1 | 1, fromEndedEvent = false) => {
      if ((viewMode === 'mushaf' || viewMode === 'full-mushaf') && mushafData?.verseKeys?.length) {
        const list = mushafData.verseKeys;
        const curIdx = highlightState.activeVerseKey
          ? list.indexOf(highlightState.activeVerseKey)
          : -1;

        if (fromEndedEvent) {
          if (prefs.repeatMode === 'ayah' && highlightState.activeVerseKey) {
            playVerseFromMushaf(highlightState.activeVerseKey);
            return;
          }
          if (!prefs.autoPlayNext) {
            setHighlightState((prev) =>
              completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
            );
            setIsPlaying(false);
            return;
          }
        }

        const baseIdx = curIdx >= 0 ? curIdx : 0;
        const nextIdx = baseIdx + delta;
        if (nextIdx >= 0 && nextIdx < list.length) {
          playVerseFromMushaf(list[nextIdx]);
          return;
        }
        if (fromEndedEvent && delta > 0 && mushafPage < MUSHAF_TOTAL_PAGES) {
          if (viewMode === 'full-mushaf') {
            pendingAutoPlayMushafRef.current = true;
            openFullMushafAtPage(mushafPage + 1);
            return;
          }
          setHighlightState((prev) =>
            completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
          );
          setIsPlaying(false);
          return;
        }
        setHighlightState((prev) =>
          completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
        );
        setIsPlaying(false);
        return;
      }

      if (!surahData?.ayahs?.length) return;
      const currentIdx = surahData.ayahs.findIndex(
        (a) => a.numberInSurah === selectedAyahNumber
      );
      const baseIdx = currentIdx >= 0 ? currentIdx : 0;

      if (fromEndedEvent) {
        if (prefs.repeatMode === 'ayah') {
          const cur = surahData.ayahs[baseIdx];
          if (cur) void startAudioUrl(`${selectedSurah}:${cur.numberInSurah}`, cur.audio);
          return;
        }
        if (prefs.repeatMode === 'range') {
          const rStart = Math.min(repeatRangeStart, repeatRangeEnd);
          const rEnd = Math.max(repeatRangeStart, repeatRangeEnd);
          const curNum = surahData.ayahs[baseIdx]?.numberInSurah || 1;
          const nextNum = curNum + 1 <= rEnd ? curNum + 1 : rStart;
          const nextObj = surahData.ayahs.find((a) => a.numberInSurah === nextNum);
          if (nextObj) {
            void startAudioUrl(`${selectedSurah}:${nextObj.numberInSurah}`, nextObj.audio);
            return;
          }
        }
        if (prefs.repeatMode === 'surah' && baseIdx === surahData.ayahs.length - 1) {
          const first = surahData.ayahs[0];
          if (first) void startAudioUrl(`${selectedSurah}:${first.numberInSurah}`, first.audio);
          return;
        }
        if (!prefs.autoPlayNext) {
          setHighlightState((prev) =>
            completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
          );
          setIsPlaying(false);
          return;
        }
      }

      const nextIdx = baseIdx + delta;
      if (nextIdx >= 0 && nextIdx < surahData.ayahs.length) {
        const nextObj = surahData.ayahs[nextIdx];
        void startAudioUrl(`${selectedSurah}:${nextObj.numberInSurah}`, nextObj.audio);
      } else {
        setHighlightState((prev) =>
          completeActiveAyahHighlight(prev, prefs.retainCompletedOnReplay)
        );
        setIsPlaying(false);
      }
    },
    [
      viewMode,
      mushafData,
      mushafPage,
      highlightState.activeVerseKey,
      playVerseFromMushaf,
      openFullMushafAtPage,
      surahData,
      selectedAyahNumber,
      selectedSurah,
      prefs.repeatMode,
      prefs.autoPlayNext,
      prefs.retainCompletedOnReplay,
      repeatRangeStart,
      repeatRangeEnd,
      startAudioUrl,
    ]
  );

  // Sync HTMLAudioElement speed & volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = prefs.playbackSpeed;
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [prefs.playbackSpeed, volume, muted]);

  // Bookmark & Collection Actions
  async function handleCreateCollection(name: string): Promise<boolean> {
    if (!user) {
      showToast('Please sign in to save personal collections.');
      onRequireLogin();
      return false;
    }
    try {
      await apiRequest('/api/quran/collections', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      await refreshUserData();
      return true;
    } catch (err) {
      showToast((err as Error).message || 'Unable to create collection.');
      return false;
    }
  }

  async function handleDeleteCollection(id: number) {
    if (!user) return;
    await apiRequest(`/api/quran/collections/${id}`, { method: 'DELETE' });
    await refreshUserData();
    showToast('Collection removed (bookmarks moved to Unfiled).');
  }

  async function handleBookmarkAyah(
    surahNum: number,
    ayahNum: number,
    surahName: string,
    collectionName = 'Unfiled'
  ) {
    if (!user) {
      showToast('Sign in to save personal bookmarks.');
      onRequireLogin();
      return;
    }
    const existing = bookmarks.find(
      (b) => b.surah_number === surahNum && b.ayah_number === ayahNum
    );
    if (existing && existing.collection_name === collectionName && !activeCollectionPickerKey) {
      await apiRequest(`/api/quran/bookmarks/${existing.id}`, { method: 'DELETE' });
      await refreshUserData();
      showToast(`Removed bookmark ${surahNum}:${ayahNum}`);
      return;
    }
    await apiRequest('/api/quran/bookmarks', {
      method: 'POST',
      body: JSON.stringify({
        surahNumber: surahNum,
        ayahNumber: ayahNum,
        surahName,
        collectionName,
      }),
    });
    setActiveCollectionPickerKey(null);
    await refreshUserData();
    showToast(`Bookmarked ${surahNum}:${ayahNum} (${collectionName})`);
  }

  async function handleDeleteBookmark(id: number) {
    if (!user) return;
    await apiRequest(`/api/quran/bookmarks/${id}`, { method: 'DELETE' });
    await refreshUserData();
  }

  async function handleToggleMushafBookmark(page: number, label: string) {
    if (!user) {
      showToast('Sign in to bookmark Mushaf pages.');
      onRequireLogin();
      return;
    }
    const exists = mushafBookmarks.some((b) => b.page_number === page);
    if (exists) {
      await apiRequest(`/api/quran/mushaf-bookmarks/${page}`, { method: 'DELETE' });
      showToast(`Removed bookmark for Page ${page}`);
    } else {
      await apiRequest('/api/quran/mushaf-bookmarks', {
        method: 'POST',
        body: JSON.stringify({ pageNumber: page, label }),
      });
      showToast(`Bookmarked Mushaf Page ${page}`);
    }
    await refreshUserData();
  }

  async function handleDeleteMushafBookmark(page: number) {
    if (!user) return;
    await apiRequest(`/api/quran/mushaf-bookmarks/${page}`, { method: 'DELETE' });
    await refreshUserData();
  }

  async function handleSaveNote(sNum: number, aNum: number, text: string) {
    if (!user) {
      showToast('Sign in to save personal study notes.');
      onRequireLogin();
      return;
    }
    await apiRequest('/api/quran/notes', {
      method: 'POST',
      body: JSON.stringify({ surahNumber: sNum, ayahNumber: aNum, noteText: text }),
    });
    await refreshUserData();
    showToast(`Saved note on ${sNum}:${aNum}`);
  }

  async function handleDeleteNote(id: number) {
    if (!user) return;
    await apiRequest(`/api/quran/notes/${id}`, { method: 'DELETE' });
    await refreshUserData();
  }

  async function handleCopyOrShareAyah(ayah: AyahItem, mode: 'copy' | 'share') {
    const sName = surahData?.surah.englishName || `Surah ${selectedSurah}`;
    const text = `${sName} (${selectedSurah}:${ayah.numberInSurah})\n${ayah.arabic}\n${
      prefs.translationMode === 'urdu' ? ayah.urdu : ayah.english
    }`;
    try {
      if (mode === 'share' && navigator.share) {
        await navigator.share({ title: `${sName} ${selectedSurah}:${ayah.numberInSurah}`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopiedKey(`${selectedSurah}:${ayah.numberInSurah}`);
      window.setTimeout(() => setCopiedKey(null), 1800);
      showToast(mode === 'share' ? 'Verse copied cleanly for sharing.' : 'Ayah copied to clipboard.');
    } catch {
      showToast('Copied text ready.');
    }
  }

  function handleAyahJumpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const maxCount = surahData?.surah.ayahCount || ALL_114_SURAHS[selectedSurah - 1]?.numberOfAyahs || 7;
    const parsed = parseSurahAyahJump(ayahJumpInput, selectedSurah, maxCount);
    if (!parsed) {
      showToast('Enter an Ayah # (e.g. 5) or Surah:Ayah (e.g. 2:255)');
      return;
    }
    setAyahJumpInput('');
    openSurahAtAyah(parsed.surahNumber, parsed.ayahNumber);
  }

  const effectiveArabicPx = Math.round(prefs.arabicFontSize * prefs.screenZoom);
  const effectiveTranslationPx = Math.round(prefs.translationFontSize * prefs.screenZoom);
  const currentSurahMeta =
    surahs.find((s) => s.number === selectedSurah) || ALL_114_SURAHS[selectedSurah - 1];
  const showMushafReciteHint = user
    ? syncedPrefsUserId === user.id && !prefs.mushafReciteHintDismissed
    : !guestMushafHintDismissed;

  return (
    <div
      ref={containerRef}
      className={`h-[100dvh] flex flex-col overflow-hidden transition-colors ${theme.shellBg}`}
    >
      {/* Hidden Shared HTMLAudioElement */}
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          if (audioRef.current) setCurrentTime(audioRef.current.currentTime || 0);
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) setDuration(audioRef.current.duration || 0);
        }}
        onEnded={() => handleAdvanceAyah(1, true)}
        onError={() => {
          setIsPlaying(false);
          setIsLoadingAudio(false);
          setAudioError('Unable to stream audio for this reciter/Ayah.');
        }}
      />

      {/* Top App Bar (Dedicated Workspace Header — no website double-navbar) */}
      <header className={`shrink-0 relative z-20 border-b px-3 py-2 sm:px-6 pt-safe ${theme.headerBg}`}>
        <div className="mx-auto flex max-w-[1220px] items-center justify-between gap-2">
          {/* Left: Drawer Button + Book Icon + Holy Quran */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open Quran Navigation Drawer"
              title="Open Quran Navigation Drawer"
              className={`inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border ${theme.pillBg} hover:border-emerald-400`}
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setViewMode('home')}
              className="flex items-center gap-2 text-left min-w-0"
            >
              <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <span className="font-display text-sm sm:text-lg font-bold truncate">
                Holy Quran
              </span>
            </button>
          </div>

          {/* Center: Mode Switcher Tabs (Home | Surah View | Mushaf Page View) */}
          <nav
            aria-label="Quran view mode"
            className={`hidden md:flex items-center rounded-xl border p-1 ${theme.cardInnerBg}`}
          >
            {(
              [
                ['home', 'Home'],
                ['surah', 'Surah View'],
                ['mushaf', 'Mushaf Page View'],
              ] as [Exclude<QuranViewMode, 'full-mushaf'>, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  if (m === 'mushaf') openMushafAtPage(mushafPage);
                  else setViewMode(m);
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === m || (viewMode === 'full-mushaf' && m === 'mushaf')
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : `${theme.textMuted} hover:text-emerald-300`
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Right: Theme Toggle + Fullscreen + Exit */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                updatePrefs({
                  readingTheme:
                    prefs.readingTheme === 'emerald-dark' ? 'emerald-light' : 'emerald-dark',
                })
              }
              aria-label="Toggle Quran reader theme"
              title="Toggle Light / Dark Reader Theme"
              className={`inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border ${theme.pillBg} hover:border-emerald-400`}
            >
              {prefs.readingTheme === 'emerald-dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title="Fullscreen"
              className={`inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border ${theme.pillBg} hover:border-emerald-400`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            {onExit && (
              <button
                type="button"
                onClick={onExit}
                aria-label={user ? 'Exit Holy Quran to Portal' : 'Return to Academy Home'}
                title={user ? 'Back to Dashboard' : 'Back to Home'}
                className={`inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">{user ? 'Dashboard' : 'Home'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Mode Switcher Row (Always Permanently Visible) */}
        <div className="mt-1.5 flex md:hidden items-center gap-1.5">
          {(
            [
              ['home', 'Home'],
              ['surah', 'Surah View'],
              ['mushaf', 'Mushaf Page View'],
            ] as [Exclude<QuranViewMode, 'full-mushaf'>, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                if (m === 'mushaf') openMushafAtPage(mushafPage);
                else setViewMode(m);
              }}
              className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                viewMode === m || (viewMode === 'full-mushaf' && m === 'mushaf')
                  ? 'bg-emerald-500 border-emerald-400 text-white'
                  : theme.pillBg
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* First Independent Collapsible Toggle Directly Below Main Navigation Tabs */}
        {viewMode === 'surah' && (
          <div className="mx-auto mt-1.5 max-w-[1220px]">
            <button
              type="button"
              onClick={() => setControlsPanelOpen((v) => !v)}
              aria-expanded={controlsPanelOpen}
              aria-controls="quran-surah-controls-panel"
              aria-label={
                controlsPanelOpen
                  ? 'Collapse reading controls panel'
                  : 'Expand reading controls panel'
              }
              className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                controlsPanelOpen
                  ? `border-emerald-400 bg-emerald-500/15 ${theme.textPrimary}`
                  : `${theme.cardInnerBg} hover:border-emerald-400`
              }`}
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">
                  {controlsPanelOpen
                    ? 'Hide Reading & Navigation Controls'
                    : `Controls · ${currentSurahMeta?.englishName || 'Al-Faatiha'} (${selectedSurah}:${selectedAyahNumber})`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0 text-[11px]">
                <span>{controlsPanelOpen ? 'Collapse' : 'Controls'}</span>
                {controlsPanelOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </button>

            {/* Panel 1: Collapsible Surah Reading & Navigation Controls (Exact 2-Row Layout) */}
            {controlsPanelOpen && (
              <div
                id="quran-surah-controls-panel"
                data-testid="surah-controls-panel"
                className={`mt-2 rounded-2xl border p-2 sm:p-2.5 space-y-2 ${theme.cardBg}`}
              >
                {/* ROW 1 — Navigation and Ayah Selection: Library, Prev, Next, Ayah input, Go, 3-dot */}
                <div
                  data-testid="panel1-row-1"
                  className="flex flex-nowrap items-center gap-1 sm:gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('home')}
                    className={`inline-flex h-8 sm:h-9 shrink-0 items-center gap-1 rounded-lg sm:rounded-xl border px-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                    <span>Library</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openSurahAtAyah(selectedSurah > 1 ? selectedSurah - 1 : 114, 1)
                    }
                    aria-label="Previous Surah"
                    className={`inline-flex h-8 w-7 sm:h-9 sm:w-auto sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openSurahAtAyah(selectedSurah < 114 ? selectedSurah + 1 : 1, 1)
                    }
                    aria-label="Next Surah"
                    className={`inline-flex h-8 w-7 sm:h-9 sm:w-auto sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  </button>

                  <form
                    onSubmit={handleAyahJumpSubmit}
                    className="min-w-0 flex-1 flex items-center sm:justify-end gap-1 sm:gap-1.5"
                  >
                    <input
                      type="text"
                      value={ayahJumpInput}
                      onChange={(e) => setAyahJumpInput(e.target.value)}
                      aria-label="Jump to Ayah or Surah:Ayah"
                      placeholder="Ayah / 2:255"
                      className={`min-w-0 w-full sm:w-44 h-8 sm:h-9 rounded-lg sm:rounded-xl border px-2 sm:px-2.5 text-[11px] sm:text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
                    />
                    <button
                      type="submit"
                      className="h-8 sm:h-9 shrink-0 rounded-lg sm:rounded-xl bg-emerald-500 px-2 sm:px-3 text-[11px] sm:text-xs font-semibold text-white hover:bg-emerald-400"
                    >
                      Go
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    aria-label="Open reader settings three-dot menu"
                    className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl border ${theme.pillBg} hover:border-emerald-400`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>

                {/* ROW 2 — Reading Display Controls: Arabic Font Size, Ayah Card Width, Translation Language */}
                <div
                  data-testid="panel1-row-2"
                  className="flex flex-nowrap items-center justify-between gap-1 sm:gap-2 pt-2 border-t border-emerald-500/20"
                >
                  {/* Arabic Quran Font-Size Decrease/Increase */}
                  <div
                    className={`inline-flex h-8 sm:h-9 shrink-0 items-center rounded-lg sm:rounded-xl border px-0.5 ${theme.cardInnerBg}`}
                    title="Arabic Quran font size"
                  >
                    <button
                      type="button"
                      aria-label="Decrease Arabic font size"
                      onClick={() =>
                        updatePrefs({
                          arabicFontSize: clampArabicFontSize(prefs.arabicFontSize - 2),
                        })
                      }
                      className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span
                      data-testid="panel1-font-size-value"
                      className="px-1 font-mono text-[11px] sm:text-xs font-bold whitespace-nowrap"
                    >
                      T {prefs.arabicFontSize}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase Arabic font size"
                      onClick={() =>
                        updatePrefs({
                          arabicFontSize: clampArabicFontSize(prefs.arabicFontSize + 2),
                        })
                      }
                      className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Ayah Card Width Decrease/Increase */}
                  <div
                    className={`inline-flex h-8 sm:h-9 shrink-0 items-center rounded-lg sm:rounded-xl border px-0.5 ${theme.cardInnerBg}`}
                    title="Ayah card width"
                  >
                    <button
                      type="button"
                      aria-label="Decrease Ayah card width"
                      onClick={() =>
                        updatePrefs({
                          cardWidthPct: clampCardWidthPct(prefs.cardWidthPct - 4),
                        })
                      }
                      className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span
                      data-testid="panel1-card-width-value"
                      className="inline-flex items-center justify-center gap-0.5 px-1 font-mono text-[11px] sm:text-xs font-bold whitespace-nowrap"
                    >
                      <MoveHorizontal className="h-3 w-3 shrink-0 opacity-75" />
                      <span>{prefs.cardWidthPct}%</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Increase Ayah card width"
                      onClick={() =>
                        updatePrefs({
                          cardWidthPct: clampCardWidthPct(prefs.cardWidthPct + 4),
                        })
                      }
                      className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Translation Language Selector */}
                  <select
                    aria-label="Quick translation language selector"
                    value={prefs.translationMode}
                    onChange={(e) => {
                      const mode = e.target.value as TranslationMode;
                      updatePrefs({
                        translationMode: mode,
                        showTranslation: mode !== 'none',
                      });
                    }}
                    className={`h-8 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-44 rounded-lg sm:rounded-xl border px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-semibold outline-none truncate ${theme.inputBg}`}
                  >
                    <option value="english">English</option>
                    <option value="urdu">Urdu (اردو)</option>
                    <option value="both">English & Urdu</option>
                    <option value="none">Hide Translation</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {(viewMode === 'mushaf' || viewMode === 'full-mushaf') && (
          <MushafControlsBar
            theme={theme}
            variant={viewMode}
            open={mushafControlsOpen}
            onToggleOpen={() => setMushafControlsOpen((v) => !v)}
            pageNumber={mushafPage}
            pageData={mushafData}
            mushafZoom={mushafZoom}
            mushafBookmarks={mushafBookmarks}
            showReciteHint={showMushafReciteHint}
            onDismissReciteHint={dismissMushafReciteHint}
            primaryActionLabel={viewMode === 'mushaf' ? 'Surah' : 'Back'}
            primaryActionAriaLabel={
              viewMode === 'mushaf' ? 'Open in Surah View' : 'Back to previous view'
            }
            onPrimaryAction={() => {
              if (viewMode === 'mushaf') {
                const firstKey = mushafData?.fromVerse || '1:1';
                const [s, a] = firstKey.split(':').map(Number);
                openSurahAtAyah(s || 1, a || 1);
              } else {
                setViewMode(previousViewMode);
              }
            }}
            onChangePage={(p) =>
              viewMode === 'mushaf' ? openMushafAtPage(p) : openFullMushafAtPage(p)
            }
            onZoomChange={(z) => setMushafZoom(z)}
            onToggleBookmarkPage={(p, lbl) => void handleToggleMushafBookmark(p, lbl)}
            onOpenMenu={() => setMenuOpen(true)}
          />
        )}
      </header>

      {/* Non-intrusive Toast Banner */}
      {toast && (
        <div className="shrink-0 mx-auto mt-2 max-w-md rounded-xl border border-emerald-400/50 bg-emerald-600 px-4 py-1.5 text-center text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* MAIN SINGLE SCROLL CONTAINER */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4 sm:pb-6">
        {viewMode === 'home' && (
          <QuranHome
            theme={theme}
            surahs={surahs}
            history={history}
            recentReads={recentReads}
            bookmarks={bookmarks}
            collections={collections}
            mushafBookmarks={mushafBookmarks}
            notes={notes}
            books={books}
            onResumeRecitation={(sNum, aNum) => openSurahAtAyah(sNum, aNum)}
            onOpenSurah={(sNum, aNum) => openSurahAtAyah(sNum, aNum ?? 1)}
            onOpenMushaf={(pNum) => openMushafAtPage(pNum)}
            onOpenStudyNotes={() => {
              setNotesDraft(null);
              setNotesModalOpen(true);
            }}
            onOpenBooksModal={() => setBooksModalOpen(true)}
            onCreateCollection={handleCreateCollection}
            onDeleteCollection={handleDeleteCollection}
            onDeleteBookmark={handleDeleteBookmark}
            onDeleteMushafBookmark={handleDeleteMushafBookmark}
          />
        )}

        {viewMode === 'surah' && (
          <div className="mx-auto max-w-[1160px] px-2.5 py-3 sm:px-6 sm:py-4 space-y-3 sm:space-y-4">
            {/* Responsive Card Width Container (honors cardWidthPct across mobile and desktop) */}
            <div
              data-testid="surah-reading-width-container"
              className="mx-auto w-full transition-all"
              style={{ maxWidth: `${prefs.cardWidthPct}%` }}
            >
              {/* Surah Header Card (Screenshot 4 Match) */}
              <div className={`mb-4 rounded-2xl border p-5 sm:p-7 text-center space-y-2 ${theme.cardBg}`}>
                <p className={`font-indopak text-3xl sm:text-4xl font-bold ${theme.goldText}`}>
                  {surahData?.surah.name || currentSurahMeta?.name}
                </p>
                <h2 className="font-display text-2xl font-bold">
                  {surahData?.surah.englishName || currentSurahMeta?.englishName}
                </h2>
                <p className={`text-xs sm:text-sm ${theme.textMuted}`}>
                  {surahData?.surah.englishNameTranslation || currentSurahMeta?.englishNameTranslation} ·{' '}
                  {surahData?.surah.revelationType || currentSurahMeta?.revelationType} ·{' '}
                  {surahData?.surah.ayahCount || currentSurahMeta?.numberOfAyahs} ayahs
                </p>

                {selectedSurah !== 1 && selectedSurah !== 9 && (
                  <p className={`pt-2 font-indopak text-2xl sm:text-3xl ${theme.goldText}`}>
                    بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ
                  </p>
                )}
              </div>

              {/* Loading / Error / Ayahs */}
              {loadingSurah ? (
                <div className={`flex flex-col items-center justify-center rounded-2xl border py-20 ${theme.cardBg}`}>
                  <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
                  <p className={`mt-3 text-xs ${theme.textMuted}`}>
                    Loading Surah {selectedSurah}...
                  </p>
                </div>
              ) : surahError || !surahData ? (
                <div className={`rounded-2xl border p-8 text-center ${theme.cardBg}`}>
                  <p className="text-sm text-amber-400">
                    {surahError || 'Unable to load this Surah right now.'}
                  </p>
                </div>
              ) : (
                <div
                  className="flex flex-col"
                  style={{ gap: `${prefs.ayahSpacing}px` }}
                >
                  {surahData.ayahs.map((ayah) => {
                    const verseKey = `${selectedSurah}:${ayah.numberInSurah}`;
                    const hlStatus = getVerseHighlightStatus(
                      highlightState,
                      verseKey,
                      prefs.highlightingEnabled
                    );
                    const isThisActive = hlStatus === 'active';
                    const isThisCompleted = hlStatus === 'completed';
                    const isSelected = selectedAyahNumber === ayah.numberInSurah;
                    const existingBm = bookmarks.find(
                      (b) => b.surah_number === selectedSurah && b.ayah_number === ayah.numberInSurah
                    );
                    const existingNote = notes.find(
                      (n) => n.surah_number === selectedSurah && n.ayah_number === ayah.numberInSurah
                    );
                    const ayahIndopakPage = ayah.indopakPage || ayah.page;

                    // Live Blue / Green highlighting rules
                    const cardHighlightClasses = isThisActive
                      ? 'border-blue-500 bg-blue-600/15 ring-2 ring-blue-400/60'
                      : isThisCompleted
                        ? 'border-emerald-400 bg-emerald-500/20'
                        : isSelected
                          ? `${theme.cardBg} ring-1 ring-amber-400/70`
                          : theme.cardBg;

                    return (
                      <article
                        key={verseKey}
                        ref={(el) => {
                          ayahRefs.current[verseKey] = el;
                        }}
                        data-verse-key={verseKey}
                        data-highlight={hlStatus}
                        onClick={() => setSelectedAyahNumber(ayah.numberInSurah)}
                        className={`rounded-2xl border p-4 sm:p-6 transition-colors ${cardHighlightClasses}`}
                      >
                        {/* Top Action Bar (Screenshot 4 match) */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          <div className="flex items-center gap-2.5">
                            {prefs.showAyahNumbers && (
                              <span
                                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                                  isThisActive
                                    ? 'bg-blue-500 text-white'
                                    : isThisCompleted
                                      ? 'bg-emerald-500 text-white'
                                      : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                                }`}
                              >
                                {ayah.numberInSurah}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openMushafAtPage(ayahIndopakPage);
                              }}
                              className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium ${theme.pillBg} hover:border-emerald-400`}
                              title={`Open Mushaf Page ${ayahIndopakPage}`}
                            >
                              Juz {ayah.juz} · p.{ayahIndopakPage}
                            </button>

                            {isThisActive && (
                              <span className="rounded-full bg-blue-500 px-2 py-0.5 text-[10px] font-bold text-white">
                                Now Reciting
                              </span>
                            )}
                            {isThisCompleted && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                Completed
                              </span>
                            )}
                          </div>

                          {/* Ayah Action Icons: Play | Share | Note | Copy | Bookmark */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={
                                isThisActive && isPlaying
                                  ? `Pause Ayah ${ayah.numberInSurah}`
                                  : `Play Ayah ${ayah.numberInSurah}`
                              }
                              title="Play Ayah"
                              onClick={(e) => {
                                e.stopPropagation();
                                playAyahInSurah(ayah);
                              }}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald-500/20 ${
                                isThisActive ? 'text-blue-400' : theme.textMuted
                              }`}
                            >
                              {isThisActive && isPlaying ? (
                                <Pause className="h-4 w-4" />
                              ) : (
                                <Play className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              aria-label={`Share Ayah ${ayah.numberInSurah}`}
                              title="Share Ayah"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyOrShareAyah(ayah, 'share');
                              }}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald-500/20 ${theme.textMuted}`}
                            >
                              <Share2 className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              aria-label={`Personal note for Ayah ${ayah.numberInSurah}`}
                              title="Add or edit study note"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNotesDraft({
                                  surahNumber: selectedSurah,
                                  ayahNumber: ayah.numberInSurah,
                                  text: existingNote?.note_text || '',
                                });
                                setNotesModalOpen(true);
                              }}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald-500/20 ${
                                existingNote ? theme.goldText : theme.textMuted
                              }`}
                            >
                              <NotebookPen className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              aria-label={`Copy Ayah ${ayah.numberInSurah}`}
                              title="Copy Ayah"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyOrShareAyah(ayah, 'copy');
                              }}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald-500/20 ${theme.textMuted}`}
                            >
                              {copiedKey === verseKey ? (
                                <Check className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </button>

                            <div className="relative">
                              <button
                                type="button"
                                aria-label={
                                  existingBm
                                    ? `Manage bookmark for Ayah ${ayah.numberInSurah}`
                                    : `Bookmark Ayah ${ayah.numberInSurah}`
                                }
                                title="Bookmark Ayah"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (collections.length > 0 && !existingBm) {
                                    setActiveCollectionPickerKey((prev) =>
                                      prev === verseKey ? null : verseKey
                                    );
                                  } else {
                                    void handleBookmarkAyah(
                                      selectedSurah,
                                      ayah.numberInSurah,
                                      surahData.surah.englishName,
                                      'Unfiled'
                                    );
                                  }
                                }}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald-500/20 ${
                                  existingBm ? theme.goldText : theme.textMuted
                                }`}
                              >
                                <Bookmark
                                  className={`h-4 w-4 ${existingBm ? 'fill-current' : ''}`}
                                />
                              </button>

                              {activeCollectionPickerKey === verseKey && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className={`absolute right-0 top-9 z-20 w-44 rounded-xl border p-2 shadow-xl space-y-1 ${theme.cardBg}`}
                                >
                                  <p className={`px-1 text-[10px] font-bold uppercase ${theme.goldText}`}>
                                    Save to Collection
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleBookmarkAyah(
                                        selectedSurah,
                                        ayah.numberInSurah,
                                        surahData.surah.englishName,
                                        'Unfiled'
                                      )
                                    }
                                    className={`w-full rounded-lg px-2 py-1 text-left text-xs ${theme.cardInnerBg}`}
                                  >
                                    Unfiled
                                  </button>
                                  {collections.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() =>
                                        void handleBookmarkAyah(
                                          selectedSurah,
                                          ayah.numberInSurah,
                                          surahData.surah.englishName,
                                          c.name
                                        )
                                      }
                                      className={`w-full rounded-lg px-2 py-1 text-left text-xs ${theme.cardInnerBg}`}
                                    >
                                      {c.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Arabic Text (IndoPak Nastaleeq or Uthmani) */}
                        {prefs.showArabic && (
                          <p
                            dir="rtl"
                            className={`break-words ${
                              prefs.script === 'indopak' ? 'font-indopak' : 'font-arabic'
                            } ${prefs.textAlign === 'center' ? 'text-center' : 'text-right'}`}
                            style={{
                              fontSize: `clamp(20px, calc(${effectiveArabicPx}px * 0.86), ${effectiveArabicPx}px)`,
                              lineHeight: prefs.lineSpacing,
                            }}
                          >
                            {ayah.arabic}
                          </p>
                        )}

                        {/* English & Urdu Translations */}
                        {prefs.showTranslation && prefs.translationMode !== 'none' && (
                          <div className="mt-4 space-y-2.5 border-t border-emerald-500/20 pt-3">
                            {(prefs.translationMode === 'english' ||
                              prefs.translationMode === 'both') && (
                              <p
                                className={theme.textMuted}
                                style={{ fontSize: `${effectiveTranslationPx}px`, lineHeight: 1.6 }}
                              >
                                {ayah.english}
                              </p>
                            )}
                            {(prefs.translationMode === 'urdu' ||
                              prefs.translationMode === 'both') && (
                              <p
                                dir="rtl"
                                className={`font-urdu text-right ${theme.textPrimary}`}
                                style={{ fontSize: `${effectiveTranslationPx + 2}px` }}
                              >
                                {ayah.urdu}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Existing Note Preview */}
                        {existingNote && (
                          <div className={`mt-3 rounded-xl border px-3 py-2 text-xs ${theme.cardInnerBg}`}>
                            <span className={`font-bold ${theme.goldText}`}>Note: </span>
                            <span>{existingNote.note_text}</span>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {viewMode === 'mushaf' && (
          <QuranMushafView
            theme={theme}
            pageNumber={mushafPage}
            pageData={mushafData}
            loading={loadingMushaf}
            error={mushafError}
            mushafZoom={mushafZoom}
            highlightState={highlightState}
            highlightingEnabled={prefs.highlightingEnabled}
            onPlayVerseFromMushaf={(vk) => playVerseFromMushaf(vk)}
          />
        )}

        {viewMode === 'full-mushaf' && (
          <QuranFullMushafView
            theme={theme}
            readingTheme={prefs.readingTheme}
            pageNumber={mushafPage}
            pageData={mushafData}
            loading={loadingMushaf}
            error={mushafError}
            mushafZoom={mushafZoom}
            autoScrollHighlight={prefs.autoScrollHighlight}
            highlightState={highlightState}
            highlightingEnabled={prefs.highlightingEnabled}
            onPlayVerseFromMushaf={(vk) => playVerseFromMushaf(vk)}
          />
        )}
      </div>

      {/* Sticky Bottom Quran Audio Player Bar */}
      <QuranAudioBar
        theme={theme}
        surahName={surahData?.surah.englishName || currentSurahMeta?.englishName || 'Al-Faatiha'}
        surahNumber={selectedSurah}
        activeAyahNumber={selectedAyahNumber}
        totalAyahs={surahData?.surah.ayahCount || currentSurahMeta?.numberOfAyahs || 7}
        isPlaying={isPlaying}
        isLoadingAudio={isLoadingAudio}
        audioError={audioError}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        playbackSpeed={prefs.playbackSpeed}
        repeatMode={prefs.repeatMode}
        autoPlayNext={prefs.autoPlayNext}
        reciter={prefs.reciter}
        onTogglePlay={handleTogglePlayBar}
        onStop={handleStopAudio}
        onPrevAyah={() => handleAdvanceAyah(-1, false)}
        onNextAyah={() => handleAdvanceAyah(1, false)}
        onSeek={(sec) => {
          if (audioRef.current) {
            audioRef.current.currentTime = sec;
            setCurrentTime(sec);
          }
        }}
        onVolumeChange={(v) => {
          setVolume(v);
          if (v > 0 && muted) setMuted(false);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        onSpeedChange={(spd) => updatePrefs({ playbackSpeed: spd })}
        onCycleRepeat={() => {
          const order: RepeatAudioMode[] = ['off', 'ayah', 'range', 'surah'];
          const next = order[(order.indexOf(prefs.repeatMode) + 1) % order.length];
          updatePrefs({ repeatMode: next });
          showToast(
            next === 'off'
              ? 'Repeat off'
              : next === 'ayah'
                ? 'Repeating current Ayah'
                : next === 'range'
                  ? `Repeating Ayahs ${repeatRangeStart}–${repeatRangeEnd}`
                  : 'Repeating Surah'
          );
        }}
        onToggleAutoPlayNext={() => updatePrefs({ autoPlayNext: !prefs.autoPlayNext })}
        onReciterChange={(rId) => updatePrefs({ reciter: rId })}
      />

      {/* Drawers & Modals */}
      <QuranDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        theme={theme}
        surahs={surahs}
        activeSurahNumber={selectedSurah}
        activeSurahAyahCount={surahData?.surah.ayahCount || currentSurahMeta?.numberOfAyahs || 7}
        bookmarks={bookmarks}
        mushafBookmarks={mushafBookmarks}
        recentReads={recentReads}
        onSelectSurahAyah={(s, a) => openSurahAtAyah(s, a ?? 1)}
        onSelectMushafPage={(p) => openMushafAtPage(p)}
      />

      <QuranThreeDotMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        theme={theme}
        prefs={prefs}
        repeatRangeStart={repeatRangeStart}
        repeatRangeEnd={repeatRangeEnd}
        totalAyahs={surahData?.surah.ayahCount || currentSurahMeta?.numberOfAyahs || 7}
        onUpdatePrefs={updatePrefs}
        onResetDisplayPrefs={resetDisplayPrefs}
        onChangeRepeatRange={(s, e) => {
          setRepeatRangeStart(s);
          setRepeatRangeEnd(e);
        }}
        onClearHighlights={() =>
          setHighlightState({ activeVerseKey: null, completedVerseKeys: [] })
        }
        onOpenBookmarksSection={() => setViewMode('home')}
        onOpenFullMushaf={() => openFullMushafAtPage()}
        onOpenNotesModal={() => {
          setNotesDraft({
            surahNumber: selectedSurah,
            ayahNumber: selectedAyahNumber,
            text:
              notes.find(
                (n) => n.surah_number === selectedSurah && n.ayah_number === selectedAyahNumber
              )?.note_text || '',
          });
          setNotesModalOpen(true);
        }}
        onShareSurah={() => {
          const txt = `${currentSurahMeta?.englishName} (Surah ${selectedSurah}) on Ishaat Al Quran Academy`;
          void navigator.clipboard?.writeText(txt);
          showToast('Surah link details copied.');
        }}
        onOpenHelpModal={() => setHelpModalOpen(true)}
        onNavigatePublic={onNavigatePublic}
      />

      <StudyNotesModal
        open={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        theme={theme}
        notes={notes}
        initialDraft={notesDraft}
        onSaveNote={handleSaveNote}
        onDeleteNote={handleDeleteNote}
        onOpenSurahAyah={(s, a) => openSurahAtAyah(s, a)}
      />

      <BooksPdfModal
        open={booksModalOpen}
        onClose={() => setBooksModalOpen(false)}
        theme={theme}
        books={books}
      />

      <ReaderHelpModal
        open={helpModalOpen}
        onClose={() => setHelpModalOpen(false)}
        theme={theme}
      />
    </div>
  );
};
