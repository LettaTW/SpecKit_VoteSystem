'use strict';

/**
 * 003 作答送出與勝者判定：Activity 的 003 方法與 features/buzz.js。
 * 測試工具直接寫在本檔，避免被 node --test 當成測試檔（research R10）。
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const buzz = require('../src/features/buzz');
const { Activity } = require('../src/activity');

// ---------------------------------------------------------------------------
// 測試工具（T002）
// ---------------------------------------------------------------------------
class FakeSocket {
  constructor(id, data) {
    this.id = id;
    this.data = { ...data };
    this.handlers = new Map();
    this.emitted = [];
  }

  on(event, handler) {
    this.handlers.set(event, handler);
  }

  emit(event, payload) {
    this.emitted.push({ event, payload });
  }

  /** 送出事件並取得 ack（處理器為同步） */
  trigger(event, payload) {
    let result;
    let called = 0;
    this.handlers.get(event)(payload, (res) => {
      called += 1;
      result = res;
    });
    if (called !== 1) throw new Error(`ack 被呼叫 ${called} 次`);
    return result;
  }

  triggerWithoutAck(event, ...args) {
    this.handlers.get(event)(...args);
  }

  events(name) {
    return this.emitted.filter((e) => e.event === name).map((e) => e.payload);
  }
}

/** 假 ctx：含真的 Activity，依序記錄 publish 呼叫 */
function createFakeCtx(activity) {
  const calls = [];
  return {
    activity,
    calls,
    publishAll: () => calls.push(['publishAll']),
    publishTeacher: () => calls.push(['publishTeacher']),
    publishGroup: (g) => calls.push(['publishGroup', g]),
    emitTo: () => calls.push(['emitTo']),
  };
}

const SHEET = { spreadsheetId: 'sheet-id', sheetId: 0, sheetTitle: '學習單' };
const SIX = [1, 2, 3, 4, 5, 6];

function questionsOf(numbers) {
  return numbers.map((n) => ({ number: n, answerCell: { row: 2 + n * 2, col: 6 } }));
}

/** 建立「搶答中」的 Activity */
function answeringActivity({ groupCount = 6, questions = SIX } = {}) {
  const activity = new Activity();
  activity.setGroupCount(groupCount);
  activity.importSheet({ sheet: SHEET, questions: questionsOf(questions) });
  activity.start();
  return activity;
}

function setup(options) {
  const activity = answeringActivity(options);
  const ctx = createFakeCtx(activity);
  return { activity, ctx };
}

/** 已註冊 buzz 事件的連線 */
function socketOf(ctx, data, id = `s-${Math.random()}`) {
  const socket = new FakeSocket(id, data);
  buzz.registerSocket(socket, ctx);
  return socket;
}

const studentSocket = (ctx, group, id) => socketOf(ctx, { role: 'student', group }, id);

// ---------------------------------------------------------------------------
// 共用事件處理（T003）
// ---------------------------------------------------------------------------
describe('buzz 共用事件處理', () => {
  test('沒有 ack 的 student:submit 直接忽略，不改狀態', () => {
    const { activity, ctx } = setup();
    const s = studentSocket(ctx, 2);
    assert.doesNotThrow(() => s.triggerWithoutAck('student:submit', { questionNumber: 1, answer: 'A' }));
    assert.doesNotThrow(() => s.triggerWithoutAck('student:submit'));
    assert.equal(activity.submissions.size, 0);
    assert.deepEqual(ctx.calls, []);
  });

  test('payload 不是物件或欄位型別錯誤 → INVALID_INPUT', () => {
    const { activity, ctx } = setup();
    const s = studentSocket(ctx, 2);
    const bads = [
      null,
      'x',
      [],
      42,
      {},
      { questionNumber: '1', answer: 'A' },
      { questionNumber: 1 },
      { questionNumber: 1, answer: 5 },
      { answer: 'A' },
    ];
    for (const bad of bads) {
      const res = s.trigger('student:submit', bad);
      assert.equal(res.ok, false, JSON.stringify(bad));
      assert.equal(res.error.code, 'INVALID_INPUT', JSON.stringify(bad));
    }
    assert.equal(activity.submissions.size, 0);
    assert.deepEqual(ctx.calls, []);
  });

  test('非預期例外 → INTERNAL_ERROR，log 不含 payload', (t) => {
    const { activity, ctx } = setup();
    activity.submit = () => {
      throw new TypeError('boom');
    };
    const logged = [];
    t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
    const s = studentSocket(ctx, 2);
    const res = s.trigger('student:submit', { questionNumber: 1, answer: '機密答案' });
    assert.equal(res.error.code, 'INTERNAL_ERROR');
    assert.equal(logged.length, 1);
    assert.ok(!logged[0].includes('機密答案'));
    assert.ok(logged[0].includes('student:submit'));
    assert.deepEqual(ctx.calls, []);
  });
});

// ---------------------------------------------------------------------------
// US1：Activity.submit（T006）
// ---------------------------------------------------------------------------
function snapshotOf(activity) {
  return JSON.stringify([...activity.submissions.entries()]);
}

describe('US1 Activity.submit', () => {
  test('成功：回傳題號與 trim 後的答案，記錄接收時間', () => {
    const activity = answeringActivity();
    const res = activity.submit({ group: 2, questionNumber: 1, answer: '  CPU \n' });
    assert.deepEqual(res, { ok: true, data: { questionNumber: 1, answer: 'CPU' } });
    const [sub] = activity.submissions.get(1);
    assert.equal(sub.group, 2);
    assert.equal(sub.answer, 'CPU');
    assert.equal(typeof sub.receivedAt, 'number');
  });

  test('中間的空白保留', () => {
    const activity = answeringActivity();
    assert.equal(activity.submit({ group: 1, questionNumber: 2, answer: ' Last In  First Out ' }).data.answer, 'Last In  First Out');
  });

  test('非搶答中 → INVALID_PHASE，狀態不變', () => {
    const notImported = new Activity();
    notImported.setGroupCount(3);
    const ready = new Activity();
    ready.setGroupCount(3);
    ready.importSheet({ sheet: SHEET, questions: questionsOf(SIX) });
    const ended = answeringActivity();
    ended.end();
    for (const activity of [notImported, ready, ended]) {
      const res = activity.submit({ group: 1, questionNumber: 1, answer: 'A' });
      assert.equal(res.error.code, 'INVALID_PHASE', activity.phase);
      assert.match(res.error.message, /不在搶答中/);
      assert.equal(activity.submissions.size, 0);
    }
  });

  test('組別不合法 → INVALID_GROUP', () => {
    const activity = answeringActivity({ groupCount: 6 });
    for (const group of [0, 7, null, undefined, 2.5, '2', -1]) {
      const res = activity.submit({ group, questionNumber: 1, answer: 'A' });
      assert.equal(res.error.code, 'INVALID_GROUP', String(group));
    }
    assert.equal(activity.submissions.size, 0);
  });

  test('題號不存在 → UNKNOWN_QUESTION', () => {
    const activity = answeringActivity();
    for (const questionNumber of [99, 0, '1', 1.5, null]) {
      const res = activity.submit({ group: 1, questionNumber, answer: 'A' });
      assert.equal(res.error.code, 'UNKNOWN_QUESTION', String(questionNumber));
    }
    assert.equal(activity.submissions.size, 0);
  });

  test('空白答案 → EMPTY_ANSWER（含全形空白、換行、tab、非字串）', () => {
    const activity = answeringActivity();
    for (const answer of ['', '   ', '　\n\t', null, 5, undefined]) {
      const res = activity.submit({ group: 1, questionNumber: 1, answer });
      assert.equal(res.error.code, 'EMPTY_ANSWER', JSON.stringify(answer));
      assert.match(res.error.message, /不能為空/);
    }
    assert.equal(activity.submissions.size, 0);
  });

  test('同組重送同一題 → ALREADY_SUBMITTED，保留第一次的答案', () => {
    const activity = answeringActivity();
    activity.submit({ group: 2, questionNumber: 1, answer: 'CPU' });
    const before = snapshotOf(activity);
    const res = activity.submit({ group: 2, questionNumber: 1, answer: 'GPU' });
    assert.equal(res.error.code, 'ALREADY_SUBMITTED');
    assert.match(res.error.message, /本組/);
    assert.equal(snapshotOf(activity), before);
    assert.equal(activity.submissions.get(1)[0].answer, 'CPU');
  });

  test('同組可送不同題', () => {
    const activity = answeringActivity();
    assert.equal(activity.submit({ group: 2, questionNumber: 1, answer: 'A' }).ok, true);
    assert.equal(activity.submit({ group: 2, questionNumber: 2, answer: 'B' }).ok, true);
  });

  test('同時違反多項時回傳最前面的錯誤', () => {
    const ended = answeringActivity();
    ended.end();
    assert.equal(ended.submit({ group: null, questionNumber: 99, answer: ' ' }).error.code, 'INVALID_PHASE');
    const activity = answeringActivity();
    assert.equal(activity.submit({ group: null, questionNumber: 99, answer: ' ' }).error.code, 'INVALID_GROUP');
    assert.equal(activity.submit({ group: 1, questionNumber: 99, answer: ' ' }).error.code, 'UNKNOWN_QUESTION');
    activity.submit({ group: 1, questionNumber: 1, answer: 'A' });
    assert.equal(activity.submit({ group: 1, questionNumber: 1, answer: ' ' }).error.code, 'EMPTY_ANSWER');
  });
});

// ---------------------------------------------------------------------------
// US1：getGroupState（T007）
// ---------------------------------------------------------------------------
describe('US1 getGroupState', () => {
  test('只含該組，依題目順序，不含 receivedAt', () => {
    const activity = answeringActivity();
    activity.submit({ group: 2, questionNumber: 3, answer: 'C' });
    activity.submit({ group: 3, questionNumber: 1, answer: 'X' });
    activity.submit({ group: 2, questionNumber: 1, answer: 'A' });
    assert.deepEqual(activity.getGroupState(2), {
      group: 2,
      submissions: [
        { questionNumber: 1, answer: 'A' },
        { questionNumber: 3, answer: 'C' },
      ],
    });
  });

  test('沒有送出時 submissions 為空；修改回傳值不影響內部', () => {
    const activity = answeringActivity();
    const state = activity.getGroupState(4);
    assert.deepEqual(state, { group: 4, submissions: [] });
    activity.submit({ group: 4, questionNumber: 1, answer: 'A' });
    const s2 = activity.getGroupState(4);
    s2.submissions[0].answer = 'hacked';
    s2.submissions.push({ questionNumber: 2, answer: 'B' });
    assert.deepEqual(activity.getGroupState(4).submissions, [{ questionNumber: 1, answer: 'A' }]);
  });
});

// ---------------------------------------------------------------------------
// US1：student:submit 事件（T008）
// ---------------------------------------------------------------------------
describe('US1 student:submit', () => {
  test('成功：ack 後依序 publishTeacher、publishGroup(該組)，不 publishAll', () => {
    const { ctx } = setup();
    const s = studentSocket(ctx, 3);
    let res;
    s.handlers.get('student:submit')({ questionNumber: 1, answer: ' CPU ' }, (r) => {
      res = r;
      ctx.calls.push(['ack']);
    });
    assert.deepEqual(res, { ok: true, data: { questionNumber: 1, answer: 'CPU' } });
    assert.deepEqual(ctx.calls, [['ack'], ['publishTeacher'], ['publishGroup', 3]]);
  });

  test('失敗時不推送', () => {
    const { ctx } = setup();
    const s = studentSocket(ctx, 3);
    assert.equal(s.trigger('student:submit', { questionNumber: 1, answer: '   ' }).error.code, 'EMPTY_ANSWER');
    assert.deepEqual(ctx.calls, []);
  });

  test('payload 夾帶 group 被忽略，以 socket.data.group 為準', () => {
    const { activity, ctx } = setup();
    const s = studentSocket(ctx, 3);
    s.trigger('student:submit', { questionNumber: 1, answer: 'A', group: 5 });
    assert.equal(activity.submissions.get(1)[0].group, 3);
    assert.deepEqual(ctx.calls, [['publishTeacher'], ['publishGroup', 3]]);
  });

  test('未選組學生與老師連線送出 → INVALID_GROUP，不推送', () => {
    const { activity, ctx } = setup();
    for (const data of [{ role: 'student', group: null }, { role: 'teacher', group: null }, { role: 'guest', group: null }]) {
      const s = socketOf(ctx, data);
      assert.equal(s.trigger('student:submit', { questionNumber: 1, answer: 'A' }).error.code, 'INVALID_GROUP', data.role);
    }
    assert.equal(activity.submissions.size, 0);
    assert.deepEqual(ctx.calls, []);
  });

  test('emitState：已選組學生收到自己組的 group:state', () => {
    const { activity, ctx } = setup();
    activity.submit({ group: 2, questionNumber: 1, answer: 'CPU' });
    const s = new FakeSocket('s', { role: 'student', group: 2 });
    buzz.emitState(s, { role: 'student', group: 2 }, ctx);
    assert.deepEqual(s.events('group:state'), [{ group: 2, submissions: [{ questionNumber: 1, answer: 'CPU' }] }]);
  });
});
