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
