'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { Activity, PHASES } = require('../src/activity');

// ---------------------------------------------------------------------------
// 初始狀態（T006）
// ---------------------------------------------------------------------------
describe('Activity 初始狀態', () => {
  test('系統剛啟動時為未匯入、組數未設定、沒有題目', () => {
    const activity = new Activity();
    assert.deepEqual(activity.getPhaseSnapshot(), {
      phase: 'NOT_IMPORTED',
      groupCount: null,
      questionNumbers: [],
    });
  });

  test('PHASES 為凍結物件，值等於鍵名', () => {
    assert.ok(Object.isFrozen(PHASES));
    assert.deepEqual(PHASES, {
      NOT_IMPORTED: 'NOT_IMPORTED',
      READY: 'READY',
      ANSWERING: 'ANSWERING',
      ENDED: 'ENDED',
    });
  });

  test('getPhaseSnapshot 回傳複本，修改不影響內部狀態', () => {
    const activity = new Activity();
    const snap = activity.getPhaseSnapshot();
    snap.phase = 'ENDED';
    snap.questionNumbers.push(99);
    assert.equal(activity.getPhaseSnapshot().phase, 'NOT_IMPORTED');
    assert.deepEqual(activity.getPhaseSnapshot().questionNumbers, []);
  });

  test('可帶 onPhaseChange 建立，也可不帶參數建立', () => {
    assert.doesNotThrow(() => new Activity());
    assert.doesNotThrow(() => new Activity({ onPhaseChange: () => {} }));
  });
});

// ---------------------------------------------------------------------------
// 共用：建立指定階段的 Activity
// ---------------------------------------------------------------------------
const SHEET = { spreadsheetId: 'sheet-id', sheetId: 0, sheetTitle: '工作表1' };
const QUESTIONS = [1, 2, 3].map((n) => ({ number: n, answerCell: { row: 2 + n * 2, col: 6 } }));

function activityIn(phase, { groupCount = 4 } = {}) {
  const activity = new Activity();
  if (groupCount !== null) activity.setGroupCount(groupCount);
  if (phase === 'NOT_IMPORTED') return activity;
  activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
  if (phase === 'READY') return activity;
  activity.start();
  if (phase === 'ANSWERING') return activity;
  activity.end();
  return activity;
}

// ---------------------------------------------------------------------------
// US2：組數設定（T020）
// ---------------------------------------------------------------------------
describe('US2 setGroupCount', () => {
  test('正整數可以設定，並回傳 { groupCount }', () => {
    for (const n of [1, 6, 1000]) {
      const activity = new Activity();
      assert.deepEqual(activity.setGroupCount(n), { ok: true, data: { groupCount: n } });
      assert.equal(activity.getPhaseSnapshot().groupCount, n);
    }
  });

  test('準備中可以重複設定', () => {
    const activity = activityIn('READY', { groupCount: 6 });
    assert.equal(activity.setGroupCount(4).ok, true);
    assert.equal(activity.getPhaseSnapshot().groupCount, 4);
  });

  test('不是正整數的組數被拒絕（INVALID_GROUP_COUNT），組數不變', () => {
    const activity = new Activity();
    activity.setGroupCount(4);
    for (const bad of [0, -1, 2.5, '6', NaN, null, undefined, Infinity]) {
      const res = activity.setGroupCount(bad);
      assert.equal(res.ok, false, String(bad));
      assert.equal(res.error.code, 'INVALID_GROUP_COUNT', String(bad));
      assert.match(res.error.message, /正整數/);
    }
    assert.equal(activity.getPhaseSnapshot().groupCount, 4);
  });

  test('搶答中與已結束不可變更組數（INVALID_PHASE 優先於格式檢查）', () => {
    for (const phase of ['ANSWERING', 'ENDED']) {
      const activity = activityIn(phase, { groupCount: 4 });
      for (const value of [6, 0]) {
        const res = activity.setGroupCount(value);
        assert.equal(res.error.code, 'INVALID_PHASE', `${phase} ${value}`);
      }
      assert.equal(activity.getPhaseSnapshot().groupCount, 4);
    }
  });
});

// ---------------------------------------------------------------------------
// US3：匯入階段規則（T030）
// ---------------------------------------------------------------------------
function recorder() {
  const calls = [];
  return { calls, onPhaseChange: (from, to) => calls.push([from, to]) };
}

describe('US3 checkCanImport / importSheet', () => {
  test('checkCanImport 只在未匯入、準備中成功', () => {
    assert.equal(activityIn('NOT_IMPORTED').checkCanImport().ok, true);
    assert.equal(activityIn('READY').checkCanImport().ok, true);
    for (const phase of ['ANSWERING', 'ENDED']) {
      const res = activityIn(phase).checkCanImport();
      assert.equal(res.error.code, 'INVALID_PHASE', phase);
      assert.match(res.error.message, /不能再匯入/);
    }
  });

  test('未匯入 → 準備中，回傳題號並通知階段變更', () => {
    const rec = recorder();
    const activity = new Activity({ onPhaseChange: rec.onPhaseChange });
    const res = activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
    assert.deepEqual(res, { ok: true, data: { questionNumbers: [1, 2, 3] } });
    assert.deepEqual(activity.getPhaseSnapshot(), { phase: 'READY', groupCount: null, questionNumbers: [1, 2, 3] });
    assert.deepEqual(rec.calls, [['NOT_IMPORTED', 'READY']]);
  });

  test('準備中重新匯入：取代題目、清空作答、保留組數', () => {
    const rec = recorder();
    const activity = new Activity({ onPhaseChange: rec.onPhaseChange });
    activity.setGroupCount(5);
    activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
    activity.submissions.set(1, [{ group: 1, answer: 'x', receivedAt: 0 }]);

    const newQuestions = [{ number: 7, answerCell: { row: 10, col: 3 } }];
    const res = activity.importSheet({ sheet: { ...SHEET, sheetId: 9 }, questions: newQuestions });

    assert.equal(res.ok, true);
    assert.deepEqual(activity.getPhaseSnapshot(), { phase: 'READY', groupCount: 5, questionNumbers: [7] });
    assert.equal(activity.submissions.size, 0);
    assert.equal(activity.sheet.sheetId, 9);
    assert.deepEqual(rec.calls, [['NOT_IMPORTED', 'READY'], ['READY', 'READY']]);
  });

  test('匯入資料格式錯誤 → INVALID_INPUT，狀態不變、不通知', () => {
    const cell = { row: 4, col: 6 };
    const bads = [
      undefined,
      {},
      { sheet: SHEET, questions: [] },
      { sheet: SHEET, questions: 'x' },
      { sheet: null, questions: QUESTIONS },
      { sheet: { spreadsheetId: 'a', sheetId: 0 }, questions: QUESTIONS },
      { sheet: { spreadsheetId: 'a', sheetId: 1.5, sheetTitle: 'S' }, questions: QUESTIONS },
      { sheet: SHEET, questions: [{ number: 1, answerCell: cell }, { number: 1, answerCell: cell }] },
      { sheet: SHEET, questions: [{ number: 0, answerCell: cell }] },
      { sheet: SHEET, questions: [{ number: 1.5, answerCell: cell }] },
      { sheet: SHEET, questions: [{ number: 1, answerCell: { row: -1, col: 6 } }] },
      { sheet: SHEET, questions: [{ number: 1, answerCell: { row: 4 } }] },
      { sheet: SHEET, questions: [{ number: 1 }] },
    ];
    const rec = recorder();
    const activity = new Activity({ onPhaseChange: rec.onPhaseChange });
    activity.setGroupCount(3);
    activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
    rec.calls.length = 0;
    const before = activity.getPhaseSnapshot();

    for (const bad of bads) {
      const res = activity.importSheet(bad);
      assert.equal(res.ok, false, JSON.stringify(bad));
      assert.equal(res.error.code, 'INVALID_INPUT', JSON.stringify(bad));
    }
    assert.deepEqual(activity.getPhaseSnapshot(), before);
    assert.deepEqual(activity.sheet, SHEET);
    assert.deepEqual(rec.calls, []);
  });

  test('搶答中、已結束不可匯入（INVALID_PHASE 優先於格式檢查）', () => {
    for (const phase of ['ANSWERING', 'ENDED']) {
      const activity = activityIn(phase);
      const before = activity.getPhaseSnapshot();
      for (const input of [{ sheet: SHEET, questions: QUESTIONS }, {}]) {
        assert.equal(activity.importSheet(input).error.code, 'INVALID_PHASE', phase);
      }
      assert.deepEqual(activity.getPhaseSnapshot(), before);
    }
  });

  test('匯入後修改傳入的陣列，不影響內部題目', () => {
    const questions = QUESTIONS.map((q) => ({ ...q, answerCell: { ...q.answerCell } }));
    const activity = new Activity();
    activity.importSheet({ sheet: SHEET, questions });
    questions.push({ number: 99, answerCell: { row: 1, col: 1 } });
    questions[0].number = 42;
    assert.deepEqual(activity.getPhaseSnapshot().questionNumbers, [1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------
// US3：開始與結束（T031）
// ---------------------------------------------------------------------------
describe('US3 start / end', () => {
  test('準備中且已設定組數 → 搶答中', () => {
    const rec = recorder();
    const activity = new Activity({ onPhaseChange: rec.onPhaseChange });
    activity.setGroupCount(4);
    activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
    assert.deepEqual(activity.start(), { ok: true, data: {} });
    assert.equal(activity.getPhaseSnapshot().phase, 'ANSWERING');
    assert.deepEqual(rec.calls.at(-1), ['READY', 'ANSWERING']);
  });

  test('未匯入時開始 → INVALID_PHASE（尚未匯入題目）', () => {
    const res = activityIn('NOT_IMPORTED').start();
    assert.equal(res.error.code, 'INVALID_PHASE');
    assert.match(res.error.message, /尚未匯入題目/);
  });

  test('準備中但組數未設定 → GROUP_COUNT_NOT_SET', () => {
    const res = activityIn('READY', { groupCount: null }).start();
    assert.equal(res.error.code, 'GROUP_COUNT_NOT_SET');
    assert.match(res.error.message, /設定組數/);
  });

  test('搶答中、已結束再開始 → INVALID_PHASE', () => {
    for (const phase of ['ANSWERING', 'ENDED']) {
      assert.equal(activityIn(phase).start().error.code, 'INVALID_PHASE', phase);
    }
  });

  test('搶答中 → 已結束', () => {
    const rec = recorder();
    const activity = new Activity({ onPhaseChange: rec.onPhaseChange });
    activity.setGroupCount(2);
    activity.importSheet({ sheet: SHEET, questions: QUESTIONS });
    activity.start();
    assert.deepEqual(activity.end(), { ok: true, data: {} });
    assert.equal(activity.getPhaseSnapshot().phase, 'ENDED');
    assert.deepEqual(rec.calls.at(-1), ['ANSWERING', 'ENDED']);
  });

  test('未開始或已結束時結束 → INVALID_PHASE，訊息依情況不同', () => {
    for (const phase of ['NOT_IMPORTED', 'READY']) {
      const res = activityIn(phase).end();
      assert.equal(res.error.code, 'INVALID_PHASE', phase);
      assert.match(res.error.message, /尚未開始/);
    }
    const res = activityIn('ENDED').end();
    assert.equal(res.error.code, 'INVALID_PHASE');
    assert.match(res.error.message, /已經結束/);
  });

  test('每個失敗案例都不改變狀態、不通知', () => {
    const cases = [
      ['NOT_IMPORTED', 'start'],
      ['NOT_IMPORTED', 'end'],
      ['READY', 'end'],
      ['ANSWERING', 'start'],
      ['ENDED', 'start'],
      ['ENDED', 'end'],
    ];
    for (const [phase, method] of cases) {
      const activity = activityIn(phase);
      const rec = recorder();
      activity._onPhaseChange = rec.onPhaseChange;
      const before = activity.getPhaseSnapshot();
      assert.equal(activity[method]().ok, false, `${phase}.${method}`);
      assert.deepEqual(activity.getPhaseSnapshot(), before, `${phase}.${method}`);
      assert.deepEqual(rec.calls, [], `${phase}.${method}`);
    }
    const noCount = activityIn('READY', { groupCount: null });
    const rec = recorder();
    noCount._onPhaseChange = rec.onPhaseChange;
    noCount.start();
    assert.equal(noCount.getPhaseSnapshot().phase, 'READY');
    assert.deepEqual(rec.calls, []);
  });
});
