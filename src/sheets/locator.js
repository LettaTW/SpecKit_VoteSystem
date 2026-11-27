'use strict';

/**
 * Guided Notes 定位與網址解析（純函式：不做 I/O、不引用外部模組、不修改輸入、不 throw）。
 *
 * - 介面：docs/interfaces.md 6.1；specs/002-guided-notes-import/contracts/locator.md。
 * - 規則：design D3、D4；specs/002-guided-notes-import/data-model.md。
 * - 匯出用的 toA1、resolveMergeTopLeft 屬於 004（specs/004-results-export/contracts/locator.md）。
 */

const HEADER_NUMBER = '題號';
const HEADER_ANSWER = '作答';

/** 錯誤訊息（data-model.md 第 4 節） */
const MESSAGES = Object.freeze({
  INVALID_URL: '這不是 Google Sheets 網址。請貼上 https://docs.google.com/spreadsheets/d/… 開頭的完整網址。',
  HEADER_NOT_FOUND: '找不到同一列同時含「題號」與「作答」的標題列。請確認講義格式與所選分頁。',
  NO_QUESTIONS: '標題列下方找不到任何題號。題號欄需填半形純數字（例如 1、2、3）。',
  invalidNumber: (row, n) => `第 ${row} 列的題號「${n}」無效，題號必須是 1 以上的整數。請修正講義後重新匯入。`,
  duplicate: (row, n) => `題號 ${n} 重複出現（第 ${row} 列）。請修正講義後重新匯入。`,
});

function ok(data) {
  return { ok: true, data };
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

/** A1 notation 用的工作表名稱：一律加單引號，名稱中的 ' 寫成 '' */
function quoteSheetTitle(title) {
  return `'${String(title).replace(/'/g, "''")}'`;
}

/** 非負整數字串 → number；其他回傳 null */
function parseGid(text) {
  if (text === null || !/^\d+$/.test(text)) return null;
  const gid = Number(text);
  return Number.isSafeInteger(gid) ? gid : null;
}

/**
 * 解析 Google Sheets 網址（design D4、research R1）。
 * 分頁取 #gid=，沒有時取 ?gid=，都沒有則 null（第一個分頁）。
 */
function parseSheetUrl(url) {
  const invalid = () => fail('INVALID_URL', MESSAGES.INVALID_URL);
  if (typeof url !== 'string') return invalid();

  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return invalid();
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return invalid();
  if (parsed.hostname !== 'docs.google.com') return invalid();
  const match = /^\/spreadsheets(?:\/u\/\d+)?\/d\/([A-Za-z0-9_-]+)(?:\/|$)/.exec(parsed.pathname);
  if (!match) return invalid();

  const fromHash = parseGid(new URLSearchParams(parsed.hash.slice(1)).get('gid'));
  const gid = fromHash !== null ? fromHash : parseGid(parsed.searchParams.get('gid'));
  return ok({ spreadsheetId: match[1], gid });
}

/** 儲存格轉字串；缺格視為空字串 */
function cellText(row, col) {
  const value = Array.isArray(row) ? row[col] : undefined;
  return value === undefined || value === null ? '' : String(value);
}

/** 由上往下找第一個同時含「題號」與「作答」的列（比對前移除所有空白） */
function findHeader(grid) {
  for (let row = 0; row < grid.length; row += 1) {
    if (!Array.isArray(grid[row])) continue;
    const labels = Array.from(grid[row], (_, col) => cellText(grid[row], col).replace(/\s+/g, ''));
    const numberCol = labels.indexOf(HEADER_NUMBER);
    const answerCol = labels.indexOf(HEADER_ANSWER);
    if (numberCol !== -1 && answerCol !== -1) return { row, numberCol, answerCol };
  }
  return null;
}

/**
 * 依標題文字定位題目與填空格（design D3、data-model.md 第 2 節）。
 * grid 是工作表的顯示值，索引即 0-based 座標。
 */
function locateQuestions(grid) {
  const header = Array.isArray(grid) ? findHeader(grid) : null;
  if (!header) return fail('HEADER_NOT_FOUND', MESSAGES.HEADER_NOT_FOUND);

  const questions = [];
  const seen = new Set();
  for (let row = header.row + 1; row < grid.length; row += 1) {
    const text = cellText(grid[row], header.numberCol).trim();
    if (!/^\d+(\.0+)?$/.test(text)) continue;

    const number = Number(text);
    const sheetRow = row + 1; // 工作表上看到的列號
    if (!Number.isSafeInteger(number) || number < 1) {
      return fail('INVALID_INPUT', MESSAGES.invalidNumber(sheetRow, text));
    }
    if (seen.has(number)) {
      return fail('DUPLICATE_QUESTION', MESSAGES.duplicate(sheetRow, number));
    }
    seen.add(number);
    questions.push({ number, answerCell: { row, col: header.answerCol } });
  }
  if (questions.length === 0) return fail('NO_QUESTIONS', MESSAGES.NO_QUESTIONS);
  return ok({ questions });
}

/** 0-based 欄索引 → A1 欄字母（0→A、26→AA） */
function columnLetters(col) {
  let letters = '';
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

/** 0-based 座標 → 含工作表名稱的 A1 notation（design D4） */
function toA1(sheetTitle, cell) {
  return `${quoteSheetTitle(sheetTitle)}!${columnLetters(cell.col)}${cell.row + 1}`;
}

/**
 * 座標落在合併範圍內時回傳該範圍左上角，否則回傳原座標（design D4）。
 * merges 是 Sheets API 的格式（end 不含）；API 省略值為 0 的 start 欄位。
 */
function resolveMergeTopLeft(cell, merges) {
  const { row, col } = cell;
  const found = (Array.isArray(merges) ? merges : []).find(
    (m) => row >= (m.startRowIndex ?? 0) && row < m.endRowIndex
      && col >= (m.startColumnIndex ?? 0) && col < m.endColumnIndex,
  );
  return found ? { row: found.startRowIndex ?? 0, col: found.startColumnIndex ?? 0 } : { row, col };
}

module.exports = {
  HEADER_NUMBER,
  HEADER_ANSWER,
  quoteSheetTitle,
  parseSheetUrl,
  locateQuestions,
  toA1,
  resolveMergeTopLeft,
};
