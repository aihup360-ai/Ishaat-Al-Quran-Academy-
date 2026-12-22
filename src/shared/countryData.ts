export interface CountryTimezoneOption {
  id: string;
  label: string;
}

export interface SupportedCurrencyOption {
  code: string;
  name: string;
  symbol: string;
}

export interface CountryMetadata {
  code: string;
  name: string;
  flag: string;
  callingCode: string;
  defaultTimezone: string;
  timezones: CountryTimezoneOption[];
  localCurrencyCode: string;
  localCurrencyName: string;
  localCurrencySymbol: string;
}

export const SUPPORTED_CURRENCIES: SupportedCurrencyOption[] = [
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JD' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'LKR' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
];

export const COUNTRIES: CountryMetadata[] = [
  {
    code: 'PK',
    name: 'Pakistan',
    flag: '🇵🇰',
    callingCode: '+92',
    defaultTimezone: 'Asia/Karachi',
    timezones: [{ id: 'Asia/Karachi', label: 'Pakistan Standard Time (Asia/Karachi · UTC+5)' }],
    localCurrencyCode: 'PKR',
    localCurrencyName: 'Pakistani Rupee',
    localCurrencySymbol: 'Rs',
  },
  {
    code: 'US',
    name: 'United States',
    flag: '🇺🇸',
    callingCode: '+1',
    defaultTimezone: 'America/New_York',
    timezones: [
      { id: 'America/New_York', label: 'Eastern Time (America/New_York)' },
      { id: 'America/Chicago', label: 'Central Time (America/Chicago)' },
      { id: 'America/Denver', label: 'Mountain Time (America/Denver)' },
      { id: 'America/Los_Angeles', label: 'Pacific Time (America/Los_Angeles)' },
      { id: 'America/Anchorage', label: 'Alaska Time (America/Anchorage)' },
      { id: 'Pacific/Honolulu', label: 'Hawaii Time (Pacific/Honolulu)' },
    ],
    localCurrencyCode: 'USD',
    localCurrencyName: 'US Dollar',
    localCurrencySymbol: '$',
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    flag: '🇬🇧',
    callingCode: '+44',
    defaultTimezone: 'Europe/London',
    timezones: [{ id: 'Europe/London', label: 'UK Time (Europe/London · GMT/BST)' }],
    localCurrencyCode: 'GBP',
    localCurrencyName: 'British Pound',
    localCurrencySymbol: '£',
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    flag: '🇸🇦',
    callingCode: '+966',
    defaultTimezone: 'Asia/Riyadh',
    timezones: [{ id: 'Asia/Riyadh', label: 'Arabia Standard Time (Asia/Riyadh · UTC+3)' }],
    localCurrencyCode: 'SAR',
    localCurrencyName: 'Saudi Riyal',
    localCurrencySymbol: 'SAR',
  },
  {
    code: 'AE',
    name: 'UAE',
    flag: '🇦🇪',
    callingCode: '+971',
    defaultTimezone: 'Asia/Dubai',
    timezones: [{ id: 'Asia/Dubai', label: 'Gulf Standard Time (Asia/Dubai · UTC+4)' }],
    localCurrencyCode: 'AED',
    localCurrencyName: 'UAE Dirham',
    localCurrencySymbol: 'AED',
  },
  {
    code: 'CA',
    name: 'Canada',
    flag: '🇨🇦',
    callingCode: '+1',
    defaultTimezone: 'America/Toronto',
    timezones: [
      { id: 'America/Toronto', label: 'Eastern Time (America/Toronto)' },
      { id: 'America/Winnipeg', label: 'Central Time (America/Winnipeg)' },
      { id: 'America/Edmonton', label: 'Mountain Time (America/Edmonton)' },
      { id: 'America/Vancouver', label: 'Pacific Time (America/Vancouver)' },
      { id: 'America/Halifax', label: 'Atlantic Time (America/Halifax)' },
    ],
    localCurrencyCode: 'CAD',
    localCurrencyName: 'Canadian Dollar',
    localCurrencySymbol: 'CA$',
  },
  {
    code: 'AU',
    name: 'Australia',
    flag: '🇦🇺',
    callingCode: '+61',
    defaultTimezone: 'Australia/Sydney',
    timezones: [
      { id: 'Australia/Sydney', label: 'Eastern Australia (Australia/Sydney)' },
      { id: 'Australia/Melbourne', label: 'Victoria (Australia/Melbourne)' },
      { id: 'Australia/Brisbane', label: 'Queensland (Australia/Brisbane)' },
      { id: 'Australia/Adelaide', label: 'South Australia (Australia/Adelaide)' },
      { id: 'Australia/Perth', label: 'Western Australia (Australia/Perth)' },
    ],
    localCurrencyCode: 'AUD',
    localCurrencyName: 'Australian Dollar',
    localCurrencySymbol: 'A$',
  },
  {
    code: 'IN',
    name: 'India',
    flag: '🇮🇳',
    callingCode: '+91',
    defaultTimezone: 'Asia/Kolkata',
    timezones: [{ id: 'Asia/Kolkata', label: 'India Standard Time (Asia/Kolkata · UTC+5:30)' }],
    localCurrencyCode: 'INR',
    localCurrencyName: 'Indian Rupee',
    localCurrencySymbol: '₹',
  },
  {
    code: 'MY',
    name: 'Malaysia',
    flag: '🇲🇾',
    callingCode: '+60',
    defaultTimezone: 'Asia/Kuala_Lumpur',
    timezones: [{ id: 'Asia/Kuala_Lumpur', label: 'Malaysia Time (Asia/Kuala_Lumpur · UTC+8)' }],
    localCurrencyCode: 'MYR',
    localCurrencyName: 'Malaysian Ringgit',
    localCurrencySymbol: 'RM',
  },
  {
    code: 'ID',
    name: 'Indonesia',
    flag: '🇮🇩',
    callingCode: '+62',
    defaultTimezone: 'Asia/Jakarta',
    timezones: [
      { id: 'Asia/Jakarta', label: 'Western Indonesia (Asia/Jakarta · WIB)' },
      { id: 'Asia/Makassar', label: 'Central Indonesia (Asia/Makassar · WITA)' },
      { id: 'Asia/Jayapura', label: 'Eastern Indonesia (Asia/Jayapura · WIT)' },
    ],
    localCurrencyCode: 'IDR',
    localCurrencyName: 'Indonesian Rupiah',
    localCurrencySymbol: 'Rp',
  },
  {
    code: 'SG',
    name: 'Singapore',
    flag: '🇸🇬',
    callingCode: '+65',
    defaultTimezone: 'Asia/Singapore',
    timezones: [{ id: 'Asia/Singapore', label: 'Singapore Time (Asia/Singapore · UTC+8)' }],
    localCurrencyCode: 'SGD',
    localCurrencyName: 'Singapore Dollar',
    localCurrencySymbol: 'S$',
  },
  {
    code: 'QA',
    name: 'Qatar',
    flag: '🇶🇦',
    callingCode: '+974',
    defaultTimezone: 'Asia/Qatar',
    timezones: [{ id: 'Asia/Qatar', label: 'Arabia Standard Time (Asia/Qatar · UTC+3)' }],
    localCurrencyCode: 'QAR',
    localCurrencyName: 'Qatari Riyal',
    localCurrencySymbol: 'QAR',
  },
  {
    code: 'KW',
    name: 'Kuwait',
    flag: '🇰🇼',
    callingCode: '+965',
    defaultTimezone: 'Asia/Kuwait',
    timezones: [{ id: 'Asia/Kuwait', label: 'Arabia Standard Time (Asia/Kuwait · UTC+3)' }],
    localCurrencyCode: 'KWD',
    localCurrencyName: 'Kuwaiti Dinar',
    localCurrencySymbol: 'KD',
  },
  {
    code: 'OM',
    name: 'Oman',
    flag: '🇴🇲',
    callingCode: '+968',
    defaultTimezone: 'Asia/Muscat',
    timezones: [{ id: 'Asia/Muscat', label: 'Gulf Standard Time (Asia/Muscat · UTC+4)' }],
    localCurrencyCode: 'OMR',
    localCurrencyName: 'Omani Rial',
    localCurrencySymbol: 'OMR',
  },
  {
    code: 'BH',
    name: 'Bahrain',
    flag: '🇧🇭',
    callingCode: '+973',
    defaultTimezone: 'Asia/Bahrain',
    timezones: [{ id: 'Asia/Bahrain', label: 'Arabia Standard Time (Asia/Bahrain · UTC+3)' }],
    localCurrencyCode: 'BHD',
    localCurrencyName: 'Bahraini Dinar',
    localCurrencySymbol: 'BD',
  },
  {
    code: 'EG',
    name: 'Egypt',
    flag: '🇪🇬',
    callingCode: '+20',
    defaultTimezone: 'Africa/Cairo',
    timezones: [{ id: 'Africa/Cairo', label: 'Eastern European Time (Africa/Cairo)' }],
    localCurrencyCode: 'EGP',
    localCurrencyName: 'Egyptian Pound',
    localCurrencySymbol: 'E£',
  },
  {
    code: 'JO',
    name: 'Jordan',
    flag: '🇯🇴',
    callingCode: '+962',
    defaultTimezone: 'Asia/Amman',
    timezones: [{ id: 'Asia/Amman', label: 'Jordan Time (Asia/Amman)' }],
    localCurrencyCode: 'JOD',
    localCurrencyName: 'Jordanian Dinar',
    localCurrencySymbol: 'JD',
  },
  {
    code: 'TR',
    name: 'Turkey',
    flag: '🇹🇷',
    callingCode: '+90',
    defaultTimezone: 'Europe/Istanbul',
    timezones: [{ id: 'Europe/Istanbul', label: 'Turkey Time (Europe/Istanbul · UTC+3)' }],
    localCurrencyCode: 'TRY',
    localCurrencyName: 'Turkish Lira',
    localCurrencySymbol: '₺',
  },
  {
    code: 'DE',
    name: 'Germany',
    flag: '🇩🇪',
    callingCode: '+49',
    defaultTimezone: 'Europe/Berlin',
    timezones: [{ id: 'Europe/Berlin', label: 'Central European Time (Europe/Berlin)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'FR',
    name: 'France',
    flag: '🇫🇷',
    callingCode: '+33',
    defaultTimezone: 'Europe/Paris',
    timezones: [{ id: 'Europe/Paris', label: 'Central European Time (Europe/Paris)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'NL',
    name: 'Netherlands',
    flag: '🇳🇱',
    callingCode: '+31',
    defaultTimezone: 'Europe/Amsterdam',
    timezones: [{ id: 'Europe/Amsterdam', label: 'Central European Time (Europe/Amsterdam)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'BE',
    name: 'Belgium',
    flag: '🇧🇪',
    callingCode: '+32',
    defaultTimezone: 'Europe/Brussels',
    timezones: [{ id: 'Europe/Brussels', label: 'Central European Time (Europe/Brussels)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'ES',
    name: 'Spain',
    flag: '🇪🇸',
    callingCode: '+34',
    defaultTimezone: 'Europe/Madrid',
    timezones: [{ id: 'Europe/Madrid', label: 'Central European Time (Europe/Madrid)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'IT',
    name: 'Italy',
    flag: '🇮🇹',
    callingCode: '+39',
    defaultTimezone: 'Europe/Rome',
    timezones: [{ id: 'Europe/Rome', label: 'Central European Time (Europe/Rome)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'IE',
    name: 'Ireland',
    flag: '🇮🇪',
    callingCode: '+353',
    defaultTimezone: 'Europe/Dublin',
    timezones: [{ id: 'Europe/Dublin', label: 'Irish Standard Time (Europe/Dublin)' }],
    localCurrencyCode: 'EUR',
    localCurrencyName: 'Euro',
    localCurrencySymbol: '€',
  },
  {
    code: 'CH',
    name: 'Switzerland',
    flag: '🇨🇭',
    callingCode: '+41',
    defaultTimezone: 'Europe/Zurich',
    timezones: [{ id: 'Europe/Zurich', label: 'Central European Time (Europe/Zurich)' }],
    localCurrencyCode: 'CHF',
    localCurrencyName: 'Swiss Franc',
    localCurrencySymbol: 'CHF',
  },
  {
    code: 'SE',
    name: 'Sweden',
    flag: '🇸🇪',
    callingCode: '+46',
    defaultTimezone: 'Europe/Stockholm',
    timezones: [{ id: 'Europe/Stockholm', label: 'Central European Time (Europe/Stockholm)' }],
    localCurrencyCode: 'SEK',
    localCurrencyName: 'Swedish Krona',
    localCurrencySymbol: 'kr',
  },
  {
    code: 'NO',
    name: 'Norway',
    flag: '🇳🇴',
    callingCode: '+47',
    defaultTimezone: 'Europe/Oslo',
    timezones: [{ id: 'Europe/Oslo', label: 'Central European Time (Europe/Oslo)' }],
    localCurrencyCode: 'NOK',
    localCurrencyName: 'Norwegian Krone',
    localCurrencySymbol: 'kr',
  },
  {
    code: 'DK',
    name: 'Denmark',
    flag: '🇩🇰',
    callingCode: '+45',
    defaultTimezone: 'Europe/Copenhagen',
    timezones: [{ id: 'Europe/Copenhagen', label: 'Central European Time (Europe/Copenhagen)' }],
    localCurrencyCode: 'DKK',
    localCurrencyName: 'Danish Krone',
    localCurrencySymbol: 'kr',
  },
  {
    code: 'BD',
    name: 'Bangladesh',
    flag: '🇧🇩',
    callingCode: '+880',
    defaultTimezone: 'Asia/Dhaka',
    timezones: [{ id: 'Asia/Dhaka', label: 'Bangladesh Time (Asia/Dhaka · UTC+6)' }],
    localCurrencyCode: 'BDT',
    localCurrencyName: 'Bangladeshi Taka',
    localCurrencySymbol: '৳',
  },
  {
    code: 'LK',
    name: 'Sri Lanka',
    flag: '🇱🇰',
    callingCode: '+94',
    defaultTimezone: 'Asia/Colombo',
    timezones: [{ id: 'Asia/Colombo', label: 'Sri Lanka Time (Asia/Colombo · UTC+5:30)' }],
    localCurrencyCode: 'LKR',
    localCurrencyName: 'Sri Lankan Rupee',
    localCurrencySymbol: 'LKR',
  },
  {
    code: 'ZA',
    name: 'South Africa',
    flag: '🇿🇦',
    callingCode: '+27',
    defaultTimezone: 'Africa/Johannesburg',
    timezones: [{ id: 'Africa/Johannesburg', label: 'South Africa Time (Africa/Johannesburg · UTC+2)' }],
    localCurrencyCode: 'ZAR',
    localCurrencyName: 'South African Rand',
    localCurrencySymbol: 'R',
  },
  {
    code: 'NG',
    name: 'Nigeria',
    flag: '🇳🇬',
    callingCode: '+234',
    defaultTimezone: 'Africa/Lagos',
    timezones: [{ id: 'Africa/Lagos', label: 'West Africa Time (Africa/Lagos · UTC+1)' }],
    localCurrencyCode: 'NGN',
    localCurrencyName: 'Nigerian Naira',
    localCurrencySymbol: '₦',
  },
  {
    code: 'KE',
    name: 'Kenya',
    flag: '🇰🇪',
    callingCode: '+254',
    defaultTimezone: 'Africa/Nairobi',
    timezones: [{ id: 'Africa/Nairobi', label: 'East Africa Time (Africa/Nairobi · UTC+3)' }],
    localCurrencyCode: 'KES',
    localCurrencyName: 'Kenyan Shilling',
    localCurrencySymbol: 'KSh',
  },
  {
    code: 'MA',
    name: 'Morocco',
    flag: '🇲🇦',
    callingCode: '+212',
    defaultTimezone: 'Africa/Casablanca',
    timezones: [{ id: 'Africa/Casablanca', label: 'Morocco Time (Africa/Casablanca)' }],
    localCurrencyCode: 'MAD',
    localCurrencyName: 'Moroccan Dirham',
    localCurrencySymbol: 'MAD',
  },
  {
    code: 'NZ',
    name: 'New Zealand',
    flag: '🇳🇿',
    callingCode: '+64',
    defaultTimezone: 'Pacific/Auckland',
    timezones: [{ id: 'Pacific/Auckland', label: 'New Zealand Time (Pacific/Auckland)' }],
    localCurrencyCode: 'NZD',
    localCurrencyName: 'New Zealand Dollar',
    localCurrencySymbol: 'NZ$',
  },
  {
    code: 'JP',
    name: 'Japan',
    flag: '🇯🇵',
    callingCode: '+81',
    defaultTimezone: 'Asia/Tokyo',
    timezones: [{ id: 'Asia/Tokyo', label: 'Japan Standard Time (Asia/Tokyo · UTC+9)' }],
    localCurrencyCode: 'JPY',
    localCurrencyName: 'Japanese Yen',
    localCurrencySymbol: '¥',
  },
];

export const ALL_TIMEZONE_OPTIONS: CountryTimezoneOption[] = (() => {
  const seen = new Set<string>();
  const list: CountryTimezoneOption[] = [];
  for (const country of COUNTRIES) {
    for (const tz of country.timezones) {
      if (!seen.has(tz.id)) {
        seen.add(tz.id);
        list.push(tz);
      }
    }
  }
  const extra: CountryTimezoneOption[] = [
    { id: 'UTC', label: 'Coordinated Universal Time (UTC)' },
    { id: 'Asia/Kabul', label: 'Afghanistan Time (Asia/Kabul · UTC+4:30)' },
    { id: 'Europe/Moscow', label: 'Moscow Time (Europe/Moscow · UTC+3)' },
  ];
  for (const tz of extra) {
    if (!seen.has(tz.id)) {
      seen.add(tz.id);
      list.push(tz);
    }
  }
  return list;
})();

export function findCountryByNameOrCode(input?: string | null): CountryMetadata | null {
  if (!input) return null;
  const q = input.trim().toLowerCase();
  if (!q) return null;
  const aliases: Record<string, string> = {
    usa: 'US',
    'united states of america': 'US',
    uk: 'GB',
    britain: 'GB',
    'great britain': 'GB',
    'united arab emirates': 'AE',
    uae: 'AE',
    ksa: 'SA',
  };
  const aliasCode = aliases[q];
  if (aliasCode) {
    return COUNTRIES.find((c) => c.code === aliasCode) ?? null;
  }
  return (
    COUNTRIES.find(
      (c) => c.code.toLowerCase() === q || c.name.toLowerCase() === q
    ) ?? null
  );
}

export function resolveCountryDefaults(countryNameOrCode?: string | null): CountryMetadata {
  return findCountryByNameOrCode(countryNameOrCode) ?? COUNTRIES[0];
}

export function getCurrencyInfo(code?: string | null): SupportedCurrencyOption {
  const upper = String(code || '').trim().toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === upper) ?? {
      code: 'USD',
      name: 'US Dollar',
      symbol: '$',
    }
  );
}

export function searchCountries(query: string): CountryMetadata[] {
  const q = query.trim().toLowerCase();
  if (!q) return COUNTRIES;
  return COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.callingCode.includes(q) ||
      c.localCurrencyCode.toLowerCase().includes(q) ||
      c.localCurrencyName.toLowerCase().includes(q)
  );
}

export function validateEmailAddress(email: string): boolean {
  const trimmed = String(email || '').trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateWhatsAppNumber(
  callingCode: string,
  localNumber: string
): { valid: boolean; normalized: string; normalizedCallingCode: string; normalizedLocal: string; error?: string } {
  const codeDigits = String(callingCode || '').replace(/[^\d]/g, '');
  if (codeDigits.length < 1 || codeDigits.length > 4) {
    return {
      valid: false,
      normalized: '',
      normalizedCallingCode: callingCode,
      normalizedLocal: localNumber,
      error: 'Enter a valid country calling code (e.g. +92, +1, +44).',
    };
  }
  const normalizedCallingCode = `+${codeDigits}`;
  const localDigits = String(localNumber || '').replace(/[^\d]/g, '');
  if (localDigits.length < 6 || localDigits.length > 15) {
    return {
      valid: false,
      normalized: '',
      normalizedCallingCode,
      normalizedLocal: localNumber,
      error: 'WhatsApp number must contain 6 to 15 digits.',
    };
  }
  const normalizedLocal = localNumber.trim();
  return {
    valid: true,
    normalized: `${normalizedCallingCode} ${localDigits}`,
    normalizedCallingCode,
    normalizedLocal,
  };
}

import type {
  SubjectName,
  TeacherAvailabilitySlotInput,
  TeacherQualificationEntry,
} from './types';

export const SCHEDULE_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const SCHEDULE_DURATIONS = [30, 45, 60, 90] as const;

export interface TeacherSpecializationOption {
  label: string;
  category: 'Quran & Islamic Studies' | 'Urdu Language';
  coreSubjectName: SubjectName;
}

export const TEACHER_SPECIALIZATION_CATALOG: TeacherSpecializationOption[] = [
  { label: 'Noorani Qaida', category: 'Quran & Islamic Studies', coreSubjectName: 'Noorani Qaida' },
  { label: 'Quran Reading / Nazra', category: 'Quran & Islamic Studies', coreSubjectName: 'Nazra Quran' },
  { label: 'Quran with Tajweed', category: 'Quran & Islamic Studies', coreSubjectName: 'Tajweed' },
  { label: 'Hifz-ul-Quran', category: 'Quran & Islamic Studies', coreSubjectName: 'Hifz-ul-Quran' },
  { label: 'Basic Islamic Studies', category: 'Quran & Islamic Studies', coreSubjectName: 'Islamic Studies' },
  { label: 'Urdu Language', category: 'Urdu Language', coreSubjectName: 'Islamic Studies' },
  { label: 'Urdu Reading and Writing', category: 'Urdu Language', coreSubjectName: 'Islamic Studies' },
  { label: 'Urdu Grammar and Conversation', category: 'Urdu Language', coreSubjectName: 'Islamic Studies' },
];

export const TEACHER_LANGUAGE_OPTIONS = [
  'English',
  'Urdu',
  'Arabic',
  'Punjabi',
  'Pashto',
  'Sindhi',
  'Turkish',
  'French',
  'Malay',
  'Indonesian',
  'Bengali',
  'Spanish',
] as const;

export function sanitizeCertificateDataUrl(raw: unknown): {
  certificateMimeType?: string;
  certificateDataUrl?: string;
} {
  if (typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 480_000) return {};
  const match =
    /^data:(application\/pdf|image\/png|image\/jpeg|image\/webp);base64,([A-Za-z0-9+/=]+)$/.exec(
      trimmed
    );
  if (!match) return {};
  return {
    certificateMimeType: match[1],
    certificateDataUrl: trimmed,
  };
}

export function sanitizeTeacherQualifications(raw: unknown): TeacherQualificationEntry[] {
  if (!Array.isArray(raw)) return [];
  const results: TeacherQualificationEntry[] = [];
  for (let i = 0; i < raw.length && results.length < 12; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const qualificationName = String(obj.qualificationName || '').trim().slice(0, 140);
    const institution = String(obj.institution || '').trim().slice(0, 140);
    const yearCompleted = String(obj.yearCompleted || '').trim().slice(0, 16);
    const gradeOrMarks = String(obj.gradeOrMarks || '').trim().slice(0, 60);
    if (!qualificationName) continue;
    const certName = obj.certificateFileName
      ? String(obj.certificateFileName).trim().slice(0, 140)
      : undefined;
    const certSafe = sanitizeCertificateDataUrl(obj.certificateDataUrl);
    results.push({
      id: String(obj.id || `qual-${i + 1}`).slice(0, 40),
      qualificationName,
      institution,
      yearCompleted,
      gradeOrMarks,
      certificateFileName: certName || undefined,
      certificateMimeType: certSafe.certificateMimeType,
      certificateDataUrl: certSafe.certificateDataUrl,
    });
  }
  return results;
}

export function formatQualificationsSummary(
  items: TeacherQualificationEntry[],
  fallbackText?: string
): string {
  if (items.length > 0) {
    return items
      .map((q) => {
        const parts = [q.qualificationName];
        if (q.institution) parts.push(q.institution);
        if (q.yearCompleted) parts.push(`(${q.yearCompleted})`);
        if (q.gradeOrMarks) parts.push(`[${q.gradeOrMarks}]`);
        return parts.join(' · ');
      })
      .join(' | ');
  }
  return String(fallbackText || '').trim();
}

export function sanitizeTeacherAvailabilitySlots(
  raw: unknown,
  fallbackTz: string
): TeacherAvailabilitySlotInput[] {
  if (!Array.isArray(raw)) return [];
  const validDays = new Set<string>(SCHEDULE_DAYS);
  const out: TeacherAvailabilitySlotInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dayOfWeek = String(obj.dayOfWeek || obj.day || '').trim();
    const startTime = String(obj.startTime || '').trim().slice(0, 16);
    const endTime = String(obj.endTime || '').trim().slice(0, 16);
    const timezone = String(obj.timezone || fallbackTz || 'UTC').trim().slice(0, 80);
    if (!validDays.has(dayOfWeek) || !startTime || !endTime) continue;
    if (startTime >= endTime) continue;
    out.push({ dayOfWeek, startTime, endTime, timezone });
    if (out.length >= 28) break;
  }
  return out;
}

export function sanitizeSpecializations(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of raw) {
    const clean = String(val || '').trim().slice(0, 80);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

export function mapSpecializationsToCoreSubjectNames(specializations: string[]): SubjectName[] {
  const mapped = new Set<SubjectName>();
  for (const spec of specializations) {
    const exact = TEACHER_SPECIALIZATION_CATALOG.find(
      (c) => c.label.toLowerCase() === spec.toLowerCase()
    );
    if (exact) {
      mapped.add(exact.coreSubjectName);
    } else if (spec.toLowerCase().includes('qaida')) {
      mapped.add('Noorani Qaida');
    } else if (spec.toLowerCase().includes('tajweed')) {
      mapped.add('Tajweed');
    } else if (spec.toLowerCase().includes('nazra')) {
      mapped.add('Nazra Quran');
    } else if (spec.toLowerCase().includes('hifz')) {
      mapped.add('Hifz-ul-Quran');
    } else {
      mapped.add('Islamic Studies');
    }
  }
  return Array.from(mapped);
}

export function validateTeacherStep3Profile(input: {
  specializationsCount: number;
  qualifications: TeacherQualificationEntry[];
  experienceYears: number;
  onlineExperienceYears: number;
  languagesCount: number;
  availabilityCount: number;
  availableDurationsCount: number;
  defaultHourlyRate: number;
  bio: string;
}): Record<string, string> {
  const errs: Record<string, string> = {};
  if (input.specializationsCount < 1) {
    errs.subjects = 'Select at least one teaching subject.';
  }
  const hasValidQual = input.qualifications.some(
    (q) => q.qualificationName.trim().length >= 2 && q.institution.trim().length >= 2
  );
  if (!hasValidQual) {
    errs.qualifications =
      'Add at least one qualification with title and issuing institution.';
  }
  if (!Number.isFinite(input.experienceYears) || input.experienceYears < 0) {
    errs.experienceYears = 'Enter valid total teaching experience (0 or more years).';
  }
  if (
    !Number.isFinite(input.onlineExperienceYears) ||
    input.onlineExperienceYears < 0 ||
    input.onlineExperienceYears > input.experienceYears
  ) {
    errs.onlineExperienceYears =
      'Online teaching experience cannot exceed total teaching experience.';
  }
  if (input.languagesCount < 1) {
    errs.languages = 'Select at least one teaching language.';
  }
  if (input.availabilityCount < 1) {
    errs.availability = 'Add at least one weekly availability time slot.';
  }
  if (input.availableDurationsCount < 1) {
    errs.durations = 'Select at least one preferred class duration.';
  }
  if (!Number.isFinite(input.defaultHourlyRate) || input.defaultHourlyRate <= 0) {
    errs.defaultHourlyRate = 'Enter a positive default hourly rate.';
  }
  if (input.bio.trim().length < 20) {
    errs.bio = 'Write a brief teaching introduction (at least 20 characters).';
  }
  return errs;
}
