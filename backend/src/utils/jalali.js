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
