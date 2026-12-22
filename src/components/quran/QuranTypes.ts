import type {
  QuranReaderPreferences,
  ReadingThemeMode,
} from '../../shared/quranMetadata';

export interface AyahItem {
  number: number;
  numberInSurah: number;
  juz: number;
  page: number;
  indopakPage?: number;
  arabic: string;
  words?: string[];
  english: string;
  urdu: string;
  audio: string;
  hasWordTimings?: boolean;
  wordSegments?: [number, number, number][] | null;
}

export interface SurahPayload {
  source?: string;
  surah: {
    number: number;
    name: string;
    englishName: string;
    englishNameTranslation: string;
    revelationType: string;
    ayahCount: number;
  };
  ayahs: AyahItem[];
}

export interface MushafPageLine {
  number: number;
  type: 'surah_name' | 'basmallah' | 'ayah';
  centered?: boolean;
  sura?: number;
  tokens?: { text: string; ref: string; wordId?: number }[];
}

export interface MushafPagePayload {
  pageNumber: number;
  totalPages: number;
  layoutName: string;
  fromVerse: string;
  toVerse: string;
  juzNumber: number;
  surahNumbers: number[];
  surahs: {
    number: number;
    name: string;
    englishName: string;
    englishNameTranslation: string;
    numberOfAyahs: number;
    revelationType: string;
  }[];
  verseKeys: string[];
  lines: MushafPageLine[];
  audioByVerse: Record<string, string>;
  textByVerse: Record<string, { english: string; urdu: string; surahName: string }>;
}

export interface BookmarkRecord {
  id: number;
  surah_number: number;
  ayah_number: number;
  surah_name: string;
  label: string;
  collection_name: string;
  created_at: string;
}

export interface CollectionRecord {
  id: number;
  name: string;
  created_at: string;
}

export interface MushafBookmarkRecord {
  id: number;
  page_number: number;
  label: string;
  created_at: string;
}

export interface NoteRecord {
  id: number;
  surah_number: number;
  ayah_number: number;
  note_text: string;
  updated_at: string;
}

export interface RecentReadRecord {
  id: number;
  surah_number: number;
  ayah_number: number;
  surah_name: string;
  surah_arabic_name: string;
  visited_at: string;
}

export interface ReadingHistoryRecord {
  surah_number: number;
  ayah_number: number;
  page_number: number;
  last_mushaf_page?: number;
  script_mode: string;
  updated_at: string;
}

export interface QuranBookItem {
  id: number;
  subject_id: number;
  subject_name: string;
  title: string;
  description: string;
  page_count: number;
}

export interface QuranThemeClasses {
  shellBg: string;
  headerBg: string;
  cardBg: string;
  cardInnerBg: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  goldText: string;
  pillBg: string;
  inputBg: string;
  mushafFrameBg: string;
}

export function getQuranThemeClasses(theme: ReadingThemeMode): QuranThemeClasses {
  if (theme === 'emerald-light') {
    return {
      shellBg: 'bg-[#F5F7F4] text-[#0F241B]',
      headerBg: 'bg-white/95 border-[#DCE5DF] text-[#0F241B]',
      cardBg: 'bg-white border-[#D5E2DA] shadow-sm',
      cardInnerBg: 'bg-[#F0F5F2] border-[#D5E2DA]',
      cardBorder: 'border-[#D5E2DA]',
      textPrimary: 'text-[#0F241B]',
      textMuted: 'text-[#4B6358]',
      goldText: 'text-[#9A6F1B]',
      pillBg: 'bg-[#E9F1EC] border-[#CFE0D6] text-[#14392B]',
      inputBg: 'bg-white border-[#C8DAD0] text-[#0F241B] placeholder:text-[#6B8277]',
      mushafFrameBg: 'bg-[#FFFCF4] border-[#C8B88A] text-[#171717]',
    };
  }
  if (theme === 'sepia') {
    return {
      shellBg: 'bg-[#F3EBD8] text-[#2C2217]',
      headerBg: 'bg-[#EFE4CC]/95 border-[#D8C7A4] text-[#2C2217]',
      cardBg: 'bg-[#FAF3E3] border-[#DCCBA8] shadow-sm',
      cardInnerBg: 'bg-[#EFE4CC] border-[#D8C7A4]',
      cardBorder: 'border-[#D8C7A4]',
      textPrimary: 'text-[#2C2217]',
      textMuted: 'text-[#6A5842]',
      goldText: 'text-[#8F6315]',
      pillBg: 'bg-[#E9DBBC] border-[#D2BF98] text-[#3B2C1B]',
      inputBg: 'bg-[#FCF7EB] border-[#D0BC95] text-[#2C2217] placeholder:text-[#7E6B52]',
      mushafFrameBg: 'bg-[#FBF4E2] border-[#C4A874] text-[#23190E]',
    };
  }
  // Default: Bolt Deep Emerald Dark Theme (matching screenshots 1-4)
  return {
    shellBg: 'bg-[#082218] text-[#ECFDF5]',
    headerBg: 'bg-[#0B291E]/95 border-[#194433] text-[#ECFDF5]',
    cardBg: 'bg-[#0F3124] border-[#1D4B39] shadow-lg shadow-black/20',
    cardInnerBg: 'bg-[#143C2D] border-[#215541]',
    cardBorder: 'border-[#1D4B39]',
    textPrimary: 'text-[#F0FDF9]',
    textMuted: 'text-[#A7C4B8]',
    goldText: 'text-[#D4A853]',
    pillBg: 'bg-[#143C2D] border-[#225843] text-[#D7EFE5]',
    inputBg: 'bg-[#0A251B] border-[#225843] text-[#ECFDF5] placeholder:text-[#7AA393]',
    mushafFrameBg: 'bg-[#0E2E22] border-[#386652] text-[#F5EFE0]',
  };
}

export type QuranViewMode = 'home' | 'surah' | 'mushaf' | 'full-mushaf';

export interface QuranPreferencesContextValue {
  prefs: QuranReaderPreferences;
  updatePrefs: (patch: Partial<QuranReaderPreferences>) => void;
  resetPrefs: () => void;
}
