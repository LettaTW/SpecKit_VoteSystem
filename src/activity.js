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
  // 003（specs/003-buzz-answering/data-model.md「錯誤訊息」）
  SUBMIT_NOT_ANSWERING: '目前不在搶答中，無法送出答案。',
  INVALID_GROUP: '請先選擇組別再作答。',
  UNKNOWN_QUESTION: '找不到這一題，請重新整理頁面後再試一次。',
  EMPTY_ANSWER: '答案不能為空，請輸入內容後再送出。',
  ALREADY_SUBMITTED: '本組已經送出這一題，送出後不能修改。',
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

  // -------------------------------------------------------------------------
  // 003：作答送出與勝者判定
  // -------------------------------------------------------------------------

  /**
   * 送出答案（specs/003-buzz-answering/data-model.md 第 2 節）。
   * 檢查順序：INVALID_PHASE → INVALID_GROUP → UNKNOWN_QUESTION → EMPTY_ANSWER → ALREADY_SUBMITTED。
   * 檢查與寫入為同步程式碼，中間不得 await；勝者 = submissions.get(q)[0]（research R1）。
   * 回傳不透露是否勝出（FR-006）。
   */
  submit({ group, questionNumber, answer } = {}) {
    if (this.phase !== PHASES.ANSWERING) {
      return fail('INVALID_PHASE', MESSAGES.SUBMIT_NOT_ANSWERING);
    }
    if (!Number.isInteger(group) || group < 1 || group > this.groupCount) {
      return fail('INVALID_GROUP', MESSAGES.INVALID_GROUP);
    }
    if (!this.questions.some((q) => q.number === questionNumber)) {
      return fail('UNKNOWN_QUESTION', MESSAGES.UNKNOWN_QUESTION);
    }
    const trimmed = typeof answer === 'string' ? answer.trim() : '';
    if (trimmed === '') {
      return fail('EMPTY_ANSWER', MESSAGES.EMPTY_ANSWER);
    }
    const list = this.submissions.get(questionNumber) || [];
    if (list.some((s) => s.group === group)) {
      return fail('ALREADY_SUBMITTED', MESSAGES.ALREADY_SUBMITTED);
    }
    list.push({ group, answer: trimmed, receivedAt: Date.now() });
    this.submissions.set(questionNumber, list);
    return ok({ questionNumber, answer: trimmed });
  }

  /** 某組已送出的題號與答案，依題目順序（複本，不含其他組與時間） */
  getGroupState(group) {
    const submissions = [];
    for (const q of this.questions) {
      const mine = (this.submissions.get(q.number) || []).find((s) => s.group === group);
      if (mine) submissions.push({ questionNumber: q.number, answer: mine.answer });
    }
    return { group, submissions };
  }

  /** 老師監看用：所有題目與各題依接收順序的作答（複本；index 0 為勝者） */
  getTeacherState() {
    return {
      questions: this.questions.map((q) => ({
        number: q.number,
        submissions: (this.submissions.get(q.number) || []).map((s) => ({
          group: s.group,
          answer: s.answer,
          receivedAt: s.receivedAt,
        })),
      })),
    };
  }

  /** 某題的勝者（第一筆作答），沒有作答時為 null */
  _winnerOf(number) {
    const list = this.submissions.get(number);
    return list && list.length ? list[0] : null;
  }

  /**
   * 搶答結果（供 004）：只在已結束時提供，依題目順序；無人作答 winner 為 null。
   * 其他階段回傳 null（interfaces 4.3）。
   */
  getResults() {
    if (this.phase !== PHASES.ENDED) return null;
    return this.questions.map((q) => {
      const w = this._winnerOf(q.number);
      return { number: q.number, winner: w ? { group: w.group, answer: w.answer } : null };
    });
  }

  /**
   * 匯出資料（供 004）：只在已結束時提供；cells 只含有勝者的題目，依題目順序。
   * 其他階段回傳 null（interfaces 4.3）。
   */
  getExportData() {
    if (this.phase !== PHASES.ENDED) return null;
    const cells = [];
    for (const q of this.questions) {
      const w = this._winnerOf(q.number);
      if (w) cells.push({ answerCell: { row: q.answerCell.row, col: q.answerCell.col }, answer: w.answer });
    }
    const { spreadsheetId, sheetId, sheetTitle } = this.sheet;
    return { sheet: { spreadsheetId, sheetId, sheetTitle }, cells };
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
