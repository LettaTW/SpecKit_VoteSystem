'use strict';

/**
 * Activity：系統中唯一的搶答活動狀態機（純邏輯，不做 I/O）。
 *
 * - 欄位與方法依 docs/interfaces.md 第 4 節。
 * - 可預期的錯誤一律回傳 { ok:false, error:{ code, message } }，不 throw，且狀態不變。
 * - 001 實作：階段、組數、匯入、開始、結束、getPhaseSnapshot。
 * - 003 實作：submit 與各查詢方法。
 */

const PHASES = Object.freeze({
  NOT_IMPORTED: 'NOT_IMPORTED',
  READY: 'READY',
  ANSWERING: 'ANSWERING',
  ENDED: 'ENDED',
});

/** 錯誤訊息（specs/001-roles-activity-sync/data-model.md「錯誤訊息」） */
const MESSAGES = Object.freeze({
  INVALID_GROUP_COUNT: '組數必須是正整數（1、2、3…），請重新輸入。',
  GROUP_COUNT_LOCKED: '搶答已經開始，組數不能再變更。',
  START_NOT_IMPORTED: '尚未匯入題目，請先匯入 Guided Notes 再開始搶答。',
  START_ALREADY: '搶答已經開始或已結束，不能再次開始。',
  GROUP_COUNT_NOT_SET: '尚未設定組數，請先設定組數再開始搶答。',
  END_NOT_STARTED: '搶答尚未開始，無法結束。',
  END_ALREADY: '搶答已經結束。',
  IMPORT_LOCKED: '搶答已經開始或已結束，不能再匯入題目。',
  INVALID_IMPORT: '匯入的題目資料格式不正確，請重新匯入。',
});

function ok(data = {}) {
  return { ok: true, data };
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function isNonNegativeInteger(v) {
  return Number.isInteger(v) && v >= 0;
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** importSheet 的輸入驗證（data-model.md Activity.sheet、Activity.questions） */
function isValidImport(input) {
  if (!isObject(input)) return false;
  const { sheet, questions } = input;
  if (!isObject(sheet)) return false;
  if (typeof sheet.spreadsheetId !== 'string' || sheet.spreadsheetId === '') return false;
  if (!Number.isInteger(sheet.sheetId)) return false;
  if (typeof sheet.sheetTitle !== 'string') return false;
  if (!Array.isArray(questions) || questions.length === 0) return false;

  const seen = new Set();
  for (const q of questions) {
    if (!isObject(q)) return false;
    if (!Number.isInteger(q.number) || q.number < 1 || seen.has(q.number)) return false;
    seen.add(q.number);
    if (!isObject(q.answerCell)) return false;
    if (!isNonNegativeInteger(q.answerCell.row) || !isNonNegativeInteger(q.answerCell.col)) return false;
  }
  return true;
}

class Activity {
  /**
   * @param {{ onPhaseChange?: (from: string, to: string) => void }} [options]
   *   onPhaseChange：階段成功變更後呼叫（research R9），由 server.js 注入 log。
   */
  constructor({ onPhaseChange } = {}) {
    this.phase = PHASES.NOT_IMPORTED;
    this.groupCount = null;
    this.sheet = null;
    this.questions = [];
    this.submissions = new Map();
    this._onPhaseChange = typeof onPhaseChange === 'function' ? onPhaseChange : null;
  }

  /** 改變階段並通知（僅供內部在成功路徑呼叫） */
  _setPhase(to) {
    const from = this.phase;
    this.phase = to;
    if (this._onPhaseChange) this._onPhaseChange(from, to);
  }

  /**
   * 設定組數：僅限未匯入、準備中；必須是正整數 number（不接受字串）。
   * 檢查順序：INVALID_PHASE → INVALID_GROUP_COUNT（interfaces 4.2）。
   */
  setGroupCount(count) {
    if (this.phase !== PHASES.NOT_IMPORTED && this.phase !== PHASES.READY) {
      return fail('INVALID_PHASE', MESSAGES.GROUP_COUNT_LOCKED);
    }
    if (!Number.isInteger(count) || count < 1) {
      return fail('INVALID_GROUP_COUNT', MESSAGES.INVALID_GROUP_COUNT);
    }
    this.groupCount = count;
    return ok({ groupCount: count });
  }

  /** 只在未匯入、準備中允許匯入（FR-018） */
  checkCanImport() {
    if (this.phase !== PHASES.NOT_IMPORTED && this.phase !== PHASES.READY) {
      return fail('INVALID_PHASE', MESSAGES.IMPORT_LOCKED);
    }
    return ok({});
  }

  /**
   * 匯入（或重新匯入）題目：取代 sheet 與 questions、清空 submissions、階段變為準備中，組數保留。
   * 檢查順序：INVALID_PHASE → INVALID_INPUT（research R11）。
   */
  importSheet(input) {
    const allowed = this.checkCanImport();
    if (!allowed.ok) return allowed;
    if (!isValidImport(input)) return fail('INVALID_INPUT', MESSAGES.INVALID_IMPORT);

    const { sheet, questions } = input;
    this.sheet = { spreadsheetId: sheet.spreadsheetId, sheetId: sheet.sheetId, sheetTitle: sheet.sheetTitle };
    this.questions = questions.map((q) => ({
      number: q.number,
      answerCell: { row: q.answerCell.row, col: q.answerCell.col },
    }));
    this.submissions = new Map();
    this._setPhase(PHASES.READY);
    return ok({ questionNumbers: this.questions.map((q) => q.number) });
  }

  /** 準備中且已設定組數 → 搶答中 */
  start() {
    if (this.phase === PHASES.NOT_IMPORTED) return fail('INVALID_PHASE', MESSAGES.START_NOT_IMPORTED);
    if (this.phase !== PHASES.READY) return fail('INVALID_PHASE', MESSAGES.START_ALREADY);
    if (this.groupCount === null) return fail('GROUP_COUNT_NOT_SET', MESSAGES.GROUP_COUNT_NOT_SET);
    this._setPhase(PHASES.ANSWERING);
    return ok({});
  }

  /** 搶答中 → 已結束（最終階段） */
  end() {
    if (this.phase === PHASES.ENDED) return fail('INVALID_PHASE', MESSAGES.END_ALREADY);
    if (this.phase !== PHASES.ANSWERING) return fail('INVALID_PHASE', MESSAGES.END_NOT_STARTED);
    this._setPhase(PHASES.ENDED);
    return ok({});
  }

  /** 推送給所有連線的公開狀態（複本） */
  getPhaseSnapshot() {
    return {
      phase: this.phase,
      groupCount: this.groupCount,
      questionNumbers: this.questions.map((q) => q.number),
    };
  }
}

module.exports = { Activity, PHASES, MESSAGES, ok, fail };
