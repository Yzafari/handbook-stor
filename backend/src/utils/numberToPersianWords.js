const ones = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const teens = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const tens = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const hundreds = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const scales = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیارد'];

function threeDigit(n) {
  const out = [];
  if (n >= 100) { out.push(hundreds[Math.floor(n / 100)]); n %= 100; }
  if (n >= 20) { out.push(tens[Math.floor(n / 10)]); n %= 10; }
  if (n >= 10 && n < 20) { out.push(teens[n - 10]); n = 0; }
  if (n > 0) out.push(ones[n]);
  return out.join(' و ');
}

export function numberToPersianWords(num) {
  const n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'صفر';
  const parts = [];
  let scaleIdx = 0;
  let rest = n;
  while (rest > 0) {
    const chunk = rest % 1000;
    if (chunk) parts.unshift(`${threeDigit(chunk)}${scales[scaleIdx] ? ' ' + scales[scaleIdx] : ''}`.trim());
    rest = Math.floor(rest / 1000);
    scaleIdx++;
  }
  return parts.join(' و ');
}