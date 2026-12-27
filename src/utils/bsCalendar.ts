/**
 * Official Bikram Sambat (BS) calendar converter and month-grid generator
 * covering BS 2080 - 2084 (AD 2023 - 2028) per Nepal Panchanga Nirnayak Bikas Samiti.
 */

export interface BSDate {
  year: number;
  month: number; // 1 = Baisakh ... 12 = Chaitra
  day: number;   // 1 ... 32
}

export interface BSMonthMeta {
  index: number; // 1-12
  en: string;
  np: string;
}

export const BS_MONTHS: BSMonthMeta[] = [
  { index: 1, en: 'Baisakh', np: 'वैशाख' },
  { index: 2, en: 'Jestha', np: 'जेठ' },
  { index: 3, en: 'Ashadh', np: 'असार' },
  { index: 4, en: 'Shrawan', np: 'साउन' },
  { index: 5, en: 'Bhadra', np: 'भदौ' },
  { index: 6, en: 'Ashwin', np: 'असोज' },
  { index: 7, en: 'Kartik', np: 'कार्तिक' },
  { index: 8, en: 'Mangsir', np: 'मंसिर' },
  { index: 9, en: 'Poush', np: 'पुस' },
  { index: 10, en: 'Magh', np: 'माघ' },
  { index: 11, en: 'Falgun', np: 'फागुन' },
  { index: 12, en: 'Chaitra', np: 'चैत' },
];

export const WEEKDAYS = [
  { index: 0, short: 'Sun', full: 'Sunday', np: 'आइत' },
  { index: 1, short: 'Mon', full: 'Monday', np: 'सोम' },
  { index: 2, short: 'Tue', full: 'Tuesday', np: 'मंगल' },
  { index: 3, short: 'Wed', full: 'Wednesday', np: 'बुध' },
  { index: 4, short: 'Thu', full: 'Thursday', np: 'बिही' },
  { index: 5, short: 'Fri', full: 'Friday', np: 'शुक्र' },
  { index: 6, short: 'Sat', full: 'Saturday', np: 'शनि' },
];

// Official month lengths for BS 2080..2084
export const BS_MONTH_DAYS: Record<number, number[]> = {
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 365
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 366
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 365
};

export const SUPPORTED_BS_YEARS = [2080, 2081, 2082, 2083, 2084];

// Anchor: 2080-01-01 BS == 2023-04-14 AD (UTC noon avoids DST drift)
const ANCHOR_AD_UTC = Date.UTC(2023, 3, 14);
const MS_PER_DAY = 86400000;

export function getDaysInBSMonth(year: number, month: number): number {
  const arr = BS_MONTH_DAYS[year] ?? BS_MONTH_DAYS[2083];
  return arr[Math.max(0, Math.min(11, month - 1))] ?? 30;
}

export function bsToKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function bsToADDate(year: number, month: number, day: number): Date {
  let offsetDays = 0;
  for (let y = 2080; y < year; y++) {
    const arr = BS_MONTH_DAYS[y];
    if (!arr) break;
    offsetDays += arr.reduce((a, b) => a + b, 0);
  }
  const months = BS_MONTH_DAYS[year] ?? BS_MONTH_DAYS[2083];
  for (let m = 1; m < month; m++) {
    offsetDays += months[m - 1] ?? 30;
  }
  offsetDays += day - 1;
  return new Date(ANCHOR_AD_UTC + offsetDays * MS_PER_DAY);
}

export function bsToADISO(year: number, month: number, day: number): string {
  const d = bsToADDate(year, month, day);
  return d.toISOString().slice(0, 10);
}

export function adToBS(isoOrDate: string | Date): BSDate {
  const d =
    typeof isoOrDate === 'string'
      ? (() => {
          const [y, m, day] = isoOrDate.slice(0, 10).split('-').map(Number);
          return Date.UTC(y || 2026, (m || 1) - 1, day || 1);
        })()
      : Date.UTC(isoOrDate.getFullYear(), isoOrDate.getMonth(), isoOrDate.getDate());

  let diffDays = Math.floor((d - ANCHOR_AD_UTC) / MS_PER_DAY);
  if (diffDays < 0) {
    return { year: 2080, month: 1, day: 1 };
  }

  for (const year of SUPPORTED_BS_YEARS) {
    const arr = BS_MONTH_DAYS[year];
    for (let m = 0; m < 12; m++) {
      const dim = arr[m];
      if (diffDays < dim) {
        return { year, month: m + 1, day: diffDays + 1 };
      }
      diffDays -= dim;
    }
  }
  return { year: 2084, month: 12, day: 30 };
}

export function todayBS(): BSDate {
  return adToBS(new Date());
}

export function formatBSDate(bs: BSDate): string {
  const m = BS_MONTHS[bs.month - 1];
  return `${m?.en ?? bs.month} ${bs.day}, ${bs.year} BS`;
}

export function formatBSMonthLabel(year: number, month: number): string {
  const m = BS_MONTHS[month - 1];
  return `${m?.en ?? month} (${m?.np ?? ''}) ${year}`;
}

export interface BSGridDay {
  key: string;       // "2083-09-11"
  day: number;       // 1..32
  weekday: number;   // 0=Sun..6=Sat
  adISO: string;     // "2026-12-26"
  adShort: string;   // "Dec 26"
  isToday: boolean;
}

export function getBSMonthGrid(year: number, month: number): {
  startWeekday: number;
  days: BSGridDay[];
  totalDays: number;
} {
  const totalDays = getDaysInBSMonth(year, month);
  const firstAD = bsToADDate(year, month, 1);
  const startWeekday = firstAD.getUTCDay();
  const today = todayBS();

  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const days: BSGridDay[] = [];

  for (let d = 1; d <= totalDays; d++) {
    const ad = bsToADDate(year, month, d);
    const adISO = ad.toISOString().slice(0, 10);
    const adShort = `${monthsShort[ad.getUTCMonth()]} ${ad.getUTCDate()}`;
    days.push({
      key: bsToKey(year, month, d),
      day: d,
      weekday: ad.getUTCDay(),
      adISO,
      adShort,
      isToday: today.year === year && today.month === month && today.day === d,
    });
  }

  return { startWeekday, days, totalDays };
}
