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
