import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseChineseNumber } from '../dist/index.js';

test('arabic numbers, commas, decimals', () => {
  assert.equal(parseNumber('1234'), 1234);
  assert.equal(parseNumber('1,295,000'), 1295000);
  assert.equal(parseNumber('12.5'), 12.5);
  assert.equal(parseNumber('-500'), -500);
});

test('arabic with 万/亿 units', () => {
  assert.equal(parseNumber('129.5万'), 1295000);
  assert.equal(parseNumber('80万'), 800000);
  assert.equal(parseNumber('2亿'), 200000000);
  assert.equal(parseNumber('1.2万亿'), 1.2e12);
  assert.equal(parseNumber('3千'), 3000);
});

test('chinese numerals', () => {
  assert.equal(parseChineseNumber('一百二十三'), 123);
  assert.equal(parseChineseNumber('十五'), 15);
  assert.equal(parseChineseNumber('二十'), 20);
  assert.equal(parseChineseNumber('一百零五'), 105);
  assert.equal(parseChineseNumber('一千零一十'), 1010);
  assert.equal(parseChineseNumber('两万五千'), 25000);
  assert.equal(parseChineseNumber('十万'), 100000);
  assert.equal(parseChineseNumber('一亿二千万'), 120000000);
  assert.equal(parseChineseNumber('一万亿'), 1e12);
  assert.equal(parseChineseNumber('三点五'), 3.5);
  assert.equal(parseChineseNumber('零'), 0);
});

test('colloquial trailing digit', () => {
  assert.equal(parseChineseNumber('两万五'), 25000);
  assert.equal(parseChineseNumber('一万二'), 12000);
  assert.equal(parseChineseNumber('三百五'), 350);
});

test('mixed arabic and chinese units', () => {
  assert.equal(parseNumber('1万5千'), 15000);
  assert.equal(parseNumber('129万5千'), 1295000);
});

test('chinese decimal with trailing unit scales the whole number', () => {
  // 二点五万 is how web novels usually write 25000; it used to parse as NaN
  // (and the extractor pattern dropped the 万, capturing just 2.5).
  assert.equal(parseChineseNumber('二点五万'), 25000);
  assert.equal(parseChineseNumber('一点二亿'), 120000000);
  assert.equal(parseChineseNumber('三点五千'), 3500);
  assert.equal(parseNumber('二点五万'), 25000);
  assert.equal(parseChineseNumber('三点五'), 3.5);
});

test('invalid input is NaN', () => {
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('很多')));
  assert.ok(Number.isNaN(parseChineseNumber('一二三')));
});

test('兆 unit (10^12) in arabic, chinese and decimal forms', () => {
  assert.equal(parseNumber('1.2兆'), 1.2e12);
  assert.equal(parseChineseNumber('一兆'), 1e12);
  assert.equal(parseChineseNumber('一兆二千亿'), 1.2e12);
  assert.equal(parseChineseNumber('二点五兆'), 2.5e12);
  assert.equal(parseChineseNumber('一兆五'), 1.5e12);
  assert.equal(parseNumber('3兆5千亿'), 3.5e12);
});

test('percentages parse in percentage points, all spellings agree', () => {
  // 成功率/恢复比例 in web novels is written every way; the tracked value
  // must not depend on the spelling (previously all of these were NaN).
  assert.equal(parseNumber('百分之五十'), 50);
  assert.equal(parseNumber('百分之三点五'), 3.5);
  assert.equal(parseNumber('百分之0.5'), 0.5);
  assert.equal(parseNumber('千分之五'), 0.5);
  assert.equal(parseNumber('50%'), 50);
  assert.equal(parseNumber('12.5％'), 12.5);
  assert.equal(parseNumber('三成'), 30);
  assert.equal(parseNumber('一成五'), 15);
  assert.equal(parseNumber('十成'), 100);
  assert.equal(parseNumber('半成'), 5);
  assert.ok(Number.isNaN(parseNumber('百分之很多')));
});
