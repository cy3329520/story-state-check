/**
 * Numeric parsing for Arabic and Chinese numerals.
 *
 * Handles, among others:
 *   1234  1,295,000  129.5万  2亿  1.2万亿  1.2兆  -500
 *   一百二十三  两万五千  两万五 (colloquial, = 25000)  十五  一百零五
 *   一亿二千万  一兆二千亿  三点五  1万5千 (mixed)
 *   百分之五十 / 50% / 三成 / 一成五 — percentages, in percentage points
 *   (all four examples above are 50, 50, 30, 15), so a field tracked as
 *   成功率 stays comparable however the author writes it.
 */

const CHINESE_DIGITS: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4,
  五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

const SMALL_UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
const BIG_UNITS: Record<string, number> = { 万: 10_000, 亿: 100_000_000, 兆: 1_000_000_000_000 };

/**
 * Parse a Chinese numeral (possibly mixed with Arabic digits / units).
 * Returns NaN when the string is not a recognisable number.
 */
export function parseChineseNumber(raw: string): number {
  let s = raw.trim().replace(/[\s,，]/g, '');
  if (!s) return NaN;

  let sign = 1;
  if (s.startsWith('-') || s.startsWith('负')) {
    sign = -1;
    s = s.slice(1);
  }

  // Decimal part written with 点, e.g. 三点五 / 一百点二五. A unit may
  // follow the fraction and scales the whole number: 二点五万 = 25000,
  // 一点二亿 = 120000000 (very common in web-novel balances).
  let fraction = 0;
  let decimalUnit = 1;
  const dotIndex = s.indexOf('点');
  if (dotIndex >= 0) {
    let fracPart = s.slice(dotIndex + 1);
    s = s.slice(0, dotIndex);
    if (!fracPart) return NaN;
    for (const [suffix, multiplier] of [
      ['万亿', 1e12],
      ['兆', 1e12],
      ['亿', 1e8],
      ['万', 1e4],
      ['千', 1e3],
      ['百', 100],
    ] as const) {
      if (fracPart.endsWith(suffix) && fracPart.length > suffix.length) {
        decimalUnit = multiplier;
        fracPart = fracPart.slice(0, -suffix.length);
        break;
      }
    }
    let digits = '';
    for (const ch of fracPart) {
      if (ch in CHINESE_DIGITS) digits += String(CHINESE_DIGITS[ch]);
      else if (/\d/.test(ch)) digits += ch;
      else return NaN;
    }
    if (!digits) return NaN;
    fraction = Number(`0.${digits}`);
  }

  if (!s) return sign * fraction * decimalUnit;

  // Tokenise into a stream of digit-values and unit chars.
  // Arabic runs (possibly decimal) become a single value token.
  type Token = { kind: 'value'; value: number } | { kind: 'unit'; unit: string };
  const tokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\d/.test(ch)) {
      let j = i;
      while (j < s.length && /[\d.]/.test(s[j])) j++;
      const num = Number(s.slice(i, j));
      if (Number.isNaN(num)) return NaN;
      tokens.push({ kind: 'value', value: num });
      i = j;
    } else if (ch in CHINESE_DIGITS) {
      tokens.push({ kind: 'value', value: CHINESE_DIGITS[ch] });
      i++;
    } else if (ch in SMALL_UNITS || ch in BIG_UNITS) {
      tokens.push({ kind: 'unit', unit: ch });
      i++;
    } else {
      return NaN;
    }
  }

  // Colloquial trailing digit: 两万五 = 25000, 三百五 = 350, 一千二 = 1200.
  // A final bare digit directly after a unit (other than 十) implies the
  // next-lower unit. Only apply when the digit is the very last token and
  // the token before it is a unit with nothing in between.
  const last = tokens[tokens.length - 1];
  const prev = tokens[tokens.length - 2];
  let trailingImpliedUnit = 0;
  if (
    tokens.length >= 2 &&
    last.kind === 'value' &&
    prev.kind === 'unit' &&
    prev.unit !== '十' &&
    // 一百零五: digit after 零 is a real ones digit, not implied.
    !(prev.unit === '万' && tokens.length >= 3 && tokens[tokens.length - 3].kind === 'value' && (tokens[tokens.length - 3] as { value: number }).value === 0)
  ) {
    const prevValue = SMALL_UNITS[prev.unit] ?? BIG_UNITS[prev.unit];
    // Only when the implied unit would be >= 10 (i.e. prev unit >= 100).
    if (prevValue >= 100) trailingImpliedUnit = prevValue / 10;
  }

  let total = 0; // completed big-unit sections
  let section = 0; // current 万/亿 section accumulator
  let pending: number | null = null; // digit waiting for a unit
  let sawAny = false;

  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    const isLast = t === tokens.length - 1;
    if (token.kind === 'value') {
      if (pending !== null && pending !== 0) {
        // Two digits in a row without a unit, e.g. 一二三 — not a number
        // we understand (except after 零, as in 一百零五).
        return NaN;
      }
      pending = token.value;
      sawAny = true;
      if (isLast) {
        section += pending * (trailingImpliedUnit || 1);
        pending = null;
      }
    } else if (token.unit in SMALL_UNITS) {
      const unit = SMALL_UNITS[token.unit];
      // 十五 / 十万: a leading 十 implies 一十.
      const digit = pending === null ? 1 : pending;
      section += digit * unit;
      pending = null;
      sawAny = true;
    } else {
      // Big unit 万 / 亿 closes the current section.
      const unit = BIG_UNITS[token.unit];
      const base = section + (pending ?? 0);
      if (base === 0 && !sawAny) return NaN;
      if (base === 0 && total !== 0) {
        // Compound big unit, e.g. 一万亿: scale what came before.
        total *= unit;
      } else {
        total += (base === 0 ? 1 : base) * unit;
      }
      section = 0;
      pending = null;
      sawAny = true;
    }
  }

  if (!sawAny) return NaN;
  return sign * (total + section + fraction) * decimalUnit;
}

/**
 * Parse any numeric string the extractor may capture: Arabic with commas /
 * decimals / 万·亿 suffixes, or a Chinese numeral. Returns NaN on failure.
 */
export function parseNumber(raw: string): number {
  const s = raw.trim().replace(/[\s,，]/g, '').replace(/(元|块|点|级|阶|层|重|枚|个|条|颗|瓶|本|件)$/u, '');
  if (!s) return NaN;

  // Percentages, returned in percentage points: 百分之五十 = 50,
  // 百分之三点五 = 3.5, 千分之五 = 0.5, 50% = 50.
  const fractionOf = /^(百|千|万)分之(.+)$/u.exec(s);
  if (fractionOf) {
    const value = parseNumber(fractionOf[2]);
    if (Number.isNaN(value)) return NaN;
    const scale = fractionOf[1] === '百' ? 1 : fractionOf[1] === '千' ? 0.1 : 0.01;
    return value * scale;
  }
  const percentSign = /^(.+)[%％]$/u.exec(s);
  if (percentSign) return parseNumber(percentSign[1]);

  // 成 as a tenth: 三成 = 30, 一成五 = 15, 十成 = 100, 半成 = 5.
  const cheng = /^(半|\d+(?:\.\d+)?|[零一二两三四五六七八九十]+)成([零一二两三四五六七八九])?$/u.exec(s);
  if (cheng) {
    const whole = cheng[1] === '半' ? 0.5 : parseNumber(cheng[1]);
    if (Number.isNaN(whole)) return NaN;
    const tenth = cheng[2] ? CHINESE_DIGITS[cheng[2]] : 0;
    return whole * 10 + tenth;
  }

  // Plain Arabic, optionally with a unit suffix: 129.5万, 2亿, 1.2万亿, 1.2兆, 3千
  const arabic = /^(-?\d+(?:\.\d+)?)(万亿|兆|亿|万|千|百)?$/.exec(s);
  if (arabic) {
    const unit = arabic[2];
    const multiplier =
      unit === '万亿' || unit === '兆' ? 1e12 :
      unit === '亿' ? 1e8 :
      unit === '万' ? 1e4 :
      unit === '千' ? 1e3 :
      unit === '百' ? 100 : 1;
    return Number(arabic[1]) * multiplier;
  }

  return parseChineseNumber(s);
}

/** Regex source matching one numeric token (Arabic or Chinese). */
export const NUMBER_PATTERN =
  '-?(?:[百千万]分之(?:\\d[\\d,]*(?:\\.\\d+)?|[零一二两三四五六七八九十百千万亿兆]+(?:点[零一二两三四五六七八九]+)?)|\\d[\\d,]*(?:\\.\\d+)?[%％]|(?:半|\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十]+)成[零一二两三四五六七八九]?|\\d[\\d,]*(?:\\.\\d+)?\\s*(?:万亿|兆|亿|万|千|百)?|[零一二两三四五六七八九十百千万亿兆]+(?:点[零一二两三四五六七八九]+(?:万亿|兆|亿|万|千|百)?)?|\\d[\\d,]*(?:\\.\\d+)?[万亿兆千百][零一二两三四五六七八九十百千万亿兆]*)';
