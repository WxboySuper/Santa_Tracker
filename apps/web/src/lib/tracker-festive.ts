/**
 * Festive details shown beside the globe: how to say "Merry Christmas" in the main language of the country
 * Santa is over, and whether Christmas there mostly falls on 7 January. Kept deliberately small and well known;
 * countries not listed fall back to English. Fuller cultural notes come from sourced world-content cards.
 */
export interface Greeting {
  text: string;
  language: string;
}

/** G component. */
const greeting = (text: string, language: string): Greeting => ({ text, language });
const SPANISH = greeting("¡Feliz Navidad!", "Spanish");
const PORTUGUESE = greeting("Feliz Natal", "Portuguese");
const FRENCH = greeting("Joyeux Noël", "French");
const GERMAN = greeting("Frohe Weihnachten", "German");
const ARABIC = greeting("عيد ميلاد مجيد", "Arabic");
const SWAHILI = greeting("Krismasi Njema", "Swahili");
const DUTCH = greeting("Vrolijk kerstfeest", "Dutch");
const CHINESE_TRADITIONAL = greeting("聖誕快樂", "Chinese");

const GREETINGS: Record<string, Greeting> = {
  // Asia and the Pacific
  JP: greeting("メリークリスマス", "Japanese"),
  KR: greeting("메리 크리스마스", "Korean"),
  CN: greeting("圣诞快乐", "Chinese"),
  TW: CHINESE_TRADITIONAL,
  HK: CHINESE_TRADITIONAL,
  MO: CHINESE_TRADITIONAL,
  PH: greeting("Maligayang Pasko", "Filipino"),
  ID: greeting("Selamat Natal", "Indonesian"),
  MY: greeting("Selamat Hari Krismas", "Malay"),
  VN: greeting("Chúc mừng Giáng sinh", "Vietnamese"),
  TH: greeting("สุขสันต์วันคริสต์มาส", "Thai"),
  NZ: greeting("Meri Kirihimete", "Māori"),
  WS: greeting("Manuia le Kerisimasi", "Samoan"),
  TO: greeting("Kilisimasi fiefia", "Tongan"),
  // Europe
  FR: FRENCH,
  MC: FRENCH,
  LU: FRENCH,
  DE: GERMAN,
  AT: GERMAN,
  LI: GERMAN,
  CH: GERMAN,
  ES: SPANISH,
  PT: PORTUGUESE,
  IT: greeting("Buon Natale", "Italian"),
  SM: greeting("Buon Natale", "Italian"),
  VA: greeting("Buon Natale", "Italian"),
  NL: DUTCH,
  BE: DUTCH,
  SE: greeting("God jul", "Swedish"),
  NO: greeting("God jul", "Norwegian"),
  DK: greeting("Glædelig jul", "Danish"),
  FI: greeting("Hyvää joulua", "Finnish"),
  IS: greeting("Gleðileg jól", "Icelandic"),
  IE: greeting("Nollaig Shona", "Irish"),
  PL: greeting("Wesołych Świąt", "Polish"),
  CZ: greeting("Veselé Vánoce", "Czech"),
  SK: greeting("Veselé Vianoce", "Slovak"),
  HU: greeting("Boldog karácsonyt", "Hungarian"),
  RO: greeting("Crăciun fericit", "Romanian"),
  GR: greeting("Καλά Χριστούγεννα", "Greek"),
  CY: greeting("Καλά Χριστούγεννα", "Greek"),
  HR: greeting("Sretan Božić", "Croatian"),
  RU: greeting("С Рождеством", "Russian"),
  UA: greeting("З Різдвом", "Ukrainian"),
  TR: greeting("Mutlu Noeller", "Turkish"),
  // Middle East and Africa
  EG: ARABIC,
  LB: ARABIC,
  JO: ARABIC,
  SY: ARABIC,
  IQ: ARABIC,
  MA: ARABIC,
  DZ: ARABIC,
  TN: ARABIC,
  IL: greeting("חג מולד שמח", "Hebrew"),
  KE: SWAHILI,
  TZ: SWAHILI,
  ET: greeting("መልካም ገና", "Amharic"),
  ZA: greeting("Geseënde Kersfees", "Afrikaans"),
  SN: FRENCH,
  CI: FRENCH,
  ML: FRENCH,
  CM: FRENCH,
  MG: FRENCH,
  // The Americas
  MX: SPANISH, GT: SPANISH, HN: SPANISH, SV: SPANISH, NI: SPANISH, CR: SPANISH, PA: SPANISH, CU: SPANISH, DO: SPANISH,
  CO: SPANISH, VE: SPANISH, EC: SPANISH, PE: SPANISH, BO: SPANISH, CL: SPANISH, AR: SPANISH, UY: SPANISH, PY: SPANISH,
  BR: PORTUGUESE,
  HT: greeting("Jwaye Nowèl", "Haitian Creole"),
  SR: DUTCH,
};

const ENGLISH = greeting("Merry Christmas", "English");

/**
 * Countries where most Christians keep Christmas on 7 January (the Julian calendar), so 24 December is an
 * ordinary night there for many people.
 */
const JANUARY_CHRISTMAS = new Set(["RU", "BY", "RS", "ME", "MK", "GE", "ET", "ER", "EG", "KZ", "MD"]);

/** Greeting for (local helper). */
export function greetingFor(countryCode: string | undefined): Greeting {
  return (countryCode && GREETINGS[countryCode.toUpperCase()]) || ENGLISH;
}

/** Christmas in january (local helper). */
export function christmasInJanuary(countryCode: string | undefined): boolean {
  return Boolean(countryCode && JANUARY_CHRISTMAS.has(countryCode.toUpperCase()));
}

/** "Christmas Eve, 23:40" or "Christmas morning, 00:52" at the stop's local time. */
export function festiveMoment(localDayOfMonth: number, localHour: number): "eve" | "morning" | "day" {
  if (localDayOfMonth === 24) return "eve";
  return localHour < 6 ? "morning" : "day";
}
