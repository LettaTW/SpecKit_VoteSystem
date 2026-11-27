'use strict';

// 002：src/sheets/locator.js（純函式）

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { HEADER_NUMBER, HEADER_ANSWER, quoteSheetTitle, parseSheetUrl, locateQuestions } = require('../src/sheets/locator');

const BASE = 'https://docs.google.com/spreadsheets';

/** 單題範本版面：標題在索引列 3，題號欄 1、作答欄 6，題號 1–6 在索引列 4、6…14 */
function templateGrid() {
  const grid = [['Guided Notes'], [], [], ['', '題號', '題目', '', '', '', '作答']];
  for (let n = 1; n <= 6; n += 1) {
    grid.push(['', String(n), `第 ${n} 題敘述`]);
    if (n < 6) grid.push([]);
  }
  return grid;
}

/** 以「題號」「作答」兩欄快速建表：第一列為標題，其後每個元素是一列的題號格內容 */
function simpleGrid(...cells) {
  return [['題號', '作答'], ...cells.map((c) => [c, ''])];
}

const numbersOf = (result) => result.data.questions.map((q) => q.number);

// ---------------------------------------------------------------------------
// US1：parseSheetUrl、quoteSheetTitle（T004）
// ---------------------------------------------------------------------------
describe('US1 parseSheetUrl', () => {
  const cases = [
    ['#gid', `${BASE}/d/abc-1_X/edit#gid=123`, 'abc-1_X', 123],
    ['# 優先於 ?', `${BASE}/d/abc/edit?gid=5#gid=7`, 'abc', 7],
    ['只有 ?gid', `${BASE}/d/abc/edit?gid=5`, 'abc', 5],
    ['gid 為 0', `${BASE}/d/abc/edit#gid=0`, 'abc', 0],
    ['# 後還有其他參數', `${BASE}/d/abc/edit#gid=9&range=A1`, 'abc', 9],
    ['沒有路徑尾端', `${BASE}/d/abc`, 'abc', null],
    ['分享連結', `${BASE}/d/abc/edit?usp=sharing`, 'abc', null],
    ['帳號路徑', `${BASE}/u/1/d/abc/edit`, 'abc', null],
    ['前後空白', `  ${BASE}/d/abc/edit#gid=3 \n`, 'abc', 3],
    ['http', 'http://docs.google.com/spreadsheets/d/abc/edit', 'abc', null],
  ];
  for (const [name, url, spreadsheetId, gid] of cases) {
    test(name, () => {
      assert.deepEqual(parseSheetUrl(url), { ok: true, data: { spreadsheetId, gid } });
    });
  }
});

describe('US1 quoteSheetTitle', () => {
  test('一般名稱與含空格的名稱加單引號', () => {
    assert.equal(quoteSheetTitle('工作表1'), "'工作表1'");
    assert.equal(quoteSheetTitle('Guided Notes A1'), "'Guided Notes A1'");
  });

  test("名稱中的 ' 寫成 ''", () => {
    assert.equal(quoteSheetTitle("Tom's"), "'Tom''s'");
  });

  test('標題常數', () => {
    assert.equal(HEADER_NUMBER, '題號');
    assert.equal(HEADER_ANSWER, '作答');
  });
});

// ---------------------------------------------------------------------------
// US1：locateQuestions 正常與邊界（T005）
// ---------------------------------------------------------------------------
describe('US1 locateQuestions', () => {
  test('單題範本版面得到 6 題，填空格在作答欄', () => {
    const res = locateQuestions(templateGrid());
    assert.equal(res.ok, true);
    assert.deepEqual(
      res.data.questions,
      [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, answerCell: { row: 2 + n * 2, col: 6 } })),
    );
  });

  test('版面移位，作答欄在題號欄左側', () => {
    const grid = [
      [],
      ['', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['', '作答', '', '說明', '', '題號'],
      ['', '', '', '', '', '10'],
      ['', '', '', '', '', '11'],
    ];
    assert.deepEqual(locateQuestions(grid).data.questions, [
      { number: 10, answerCell: { row: 7, col: 1 } },
      { number: 11, answerCell: { row: 8, col: 1 } },
    ]);
  });

  test('標題含半形、全形空白與換行', () => {
    const res = locateQuestions([[' 題 號 ', '作　答\n'], ['1', '']]);
    assert.deepEqual(numbersOf(res), [1]);
  });

  test('1.0、01、前後空白視為整數', () => {
    assert.deepEqual(numbersOf(locateQuestions(simpleGrid('1.0', '02', ' 3 ', '4.00'))), [1, 2, 3, 4]);
  });

  test('非純數字內容略過', () => {
    const grid = simpleGrid('1.', '(2)', 'Q3', '４', '1-1', '1.5', '-1', '第一章', '', '   ', '8');
    assert.deepEqual(locateQuestions(grid).data.questions, [{ number: 8, answerCell: { row: 11, col: 1 } }]);
  });

  test('題號不連續時依列順序保留原號', () => {
    assert.deepEqual(numbersOf(locateQuestions(simpleGrid('3', '1', '7'))), [3, 1, 7]);
  });

  test('多列像標題列時取第一列', () => {
    const grid = [['題號', '作答', ''], ['1', '', ''], ['作答', '', '題號'], ['2', '', '']];
    assert.deepEqual(locateQuestions(grid).data.questions, [
      { number: 1, answerCell: { row: 1, col: 1 } },
      { number: 2, answerCell: { row: 3, col: 1 } },
    ]);
  });

  test('同列有多個相同標題時取最左欄', () => {
    const grid = [['題號', '題號', '作答', '作答'], ['1', '2', '', '']];
    assert.deepEqual(locateQuestions(grid).data.questions, [{ number: 1, answerCell: { row: 1, col: 2 } }]);
  });

  test('標題列之上的數字不算題目', () => {
    const grid = [['99', ''], ['題號', '作答'], ['1', '']];
    assert.deepEqual(numbersOf(locateQuestions(grid)), [1]);
  });

  test('列長度不一、含空列與缺格', () => {
    const grid = [[], ['x'], ['題號', '', '作答'], [], undefined, ['1']];
    assert.deepEqual(locateQuestions(grid).data.questions, [{ number: 1, answerCell: { row: 5, col: 2 } }]);
  });

  test('不修改輸入', () => {
    const grid = templateGrid();
    const copy = structuredClone(grid);
    locateQuestions(grid);
    assert.deepEqual(grid, copy);
  });
});

// ---------------------------------------------------------------------------
// US2：錯誤案例（T014）
// ---------------------------------------------------------------------------
describe('US2 parseSheetUrl 錯誤', () => {
  const bad = [
    ['非字串', undefined],
    ['數字', 123],
    ['空字串', ''],
    ['只有空白', '   '],
    ['不是網址', 'abc'],
    ['其他網域', 'https://example.com/spreadsheets/d/abc/edit'],
    ['相似網域', 'https://docs.google.com.example.com/spreadsheets/d/abc'],
    ['其他協定', 'ftp://docs.google.com/spreadsheets/d/abc'],
    ['Google 文件', 'https://docs.google.com/document/d/abc/edit'],
    ['沒有 ID', 'https://docs.google.com/spreadsheets/d/'],
    ['ID 含非法字元', 'https://docs.google.com/spreadsheets/d/a%20b/edit'],
  ];
  for (const [name, url] of bad) {
    test(`${name} → INVALID_URL`, () => {
      const res = parseSheetUrl(url);
      assert.equal(res.ok, false);
      assert.equal(res.error.code, 'INVALID_URL');
      assert.match(res.error.message, /docs\.google\.com\/spreadsheets/);
    });
  }
});

describe('US2 locateQuestions 錯誤', () => {
  const expectError = (grid, code) => {
    const res = locateQuestions(grid);
    assert.equal(res.ok, false);
    assert.equal(res.error.code, code);
    return res.error.message;
  };

  test('HEADER_NOT_FOUND：空表、非陣列、缺一個標題、不同列、其他用詞', () => {
    for (const grid of [
      [],
      undefined,
      null,
      'x',
      [['題號'], ['1']],
      [['作答'], ['1']],
      [['題號', ''], ['', '作答']],
      [['題號', '答案'], ['1', '']],
    ]) {
      expectError(grid, 'HEADER_NOT_FOUND');
    }
  });

  test('NO_QUESTIONS：標題下沒有任何純數字', () => {
    expectError([['題號', '作答']], 'NO_QUESTIONS');
    expectError(simpleGrid('', '一', '1.'), 'NO_QUESTIONS');
  });

  test('DUPLICATE_QUESTION：指出題號與列號', () => {
    const message = expectError(simpleGrid('1', '2', '1.0'), 'DUPLICATE_QUESTION');
    assert.match(message, /題號 1 重複出現（第 4 列）/);
  });

  test('題號 0 → INVALID_INPUT，指出列號與內容', () => {
    const message = expectError(simpleGrid('1', '0'), 'INVALID_INPUT');
    assert.match(message, /第 3 列的題號「0」無效/);
  });

  test('超過安全整數的題號 → INVALID_INPUT', () => {
    expectError(simpleGrid('99999999999999999999'), 'INVALID_INPUT');
  });

  test('回傳第一個遇到的錯誤', () => {
    expectError(simpleGrid('1', '1', '0'), 'DUPLICATE_QUESTION');
    expectError(simpleGrid('0', '1', '1'), 'INVALID_INPUT');
  });
});
