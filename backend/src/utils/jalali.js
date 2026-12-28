const jalaliFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Jalali (Persian) calendar date of an instant in the Asia/Tehran timezone. */
export function getTehranJalaliDate(date = new Date()) {
  const parts = jalaliFormatter.formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  const year = get('year');
  const month = get('month');
  const day = get('day');

  if (![year, month, day].every((value) => Number.isInteger(value))) {
    throw new Error('Invalid Jalali date');
  }

  return { year, month, day };
}

/** 8-digit YYYYMMDD Jalali date key in Asia/Tehran, used as the code prefix. */
export function getTehranJalaliDayKey(date = new Date()) {
  const { year, month, day } = getTehranJalaliDate(date);
  return `${String(year).padStart(4, '0')}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}

const tehranGregorianFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Whole calendar-day difference (target - base) in Asia/Tehran. */
export function getTehranCalendarDayDiff(target, base = new Date()) {
  const toDate = (value) => (value instanceof Date ? value : new Date(value));
  const targetDate = toDate(target);
  const baseDate = toDate(base);
  if (Number.isNaN(targetDate.getTime()) || Number.isNaN(baseDate.getTime())) return null;
  const dayNumber = (date) => {
    const [year, month, day] = tehranGregorianFormatter
      .format(date)
      .split('-')
      .map((part) => Number(part));
    if (![year, month, day].every(Number.isInteger)) return NaN;
    return Date.UTC(year, month - 1, day) / (24 * 60 * 60 * 1000);
  };
  const diff = dayNumber(targetDate) - dayNumber(baseDate);
  return Number.isFinite(diff) ? diff : null;
}

const tehranDateTimeFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Exact Jalali date and time in Asia/Tehran, for user-facing messages. */
export function formatTehranJalaliDateTime(date) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return '';
  try {
    return tehranDateTimeFormatter.format(value);
  } catch {
    return '';
  }
}

export function getJalaliParts(date = new Date()) {
  const tz = 'Asia/Tehran';
  const fmtDate = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  const parts = fmtDate.formatToParts(date instanceof Date ? date : new Date(date));
  const get = (type) => String(parts.find((p) => p.type === type)?.value || '').padStart(2, '0');
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const timeParts = fmtTime.formatToParts(date instanceof Date ? date : new Date(date));
  const hour = String(timeParts.find((p) => p.type === 'hour')?.value || '00').padStart(2, '0');
  const minute = String(timeParts.find((p) => p.type === 'minute')?.value || '00').padStart(2, '0');
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    jalaliDate: `${year}/${month}/${day}`,
    time: `${hour}:${minute}`,
  };
}
