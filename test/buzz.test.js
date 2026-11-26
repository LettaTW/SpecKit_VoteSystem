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

// ---------------------------------------------------------------------------
// US2：勝者判定（T015）
// ---------------------------------------------------------------------------
describe('US2 勝者判定', () => {
  test('先送出者勝出；後到者被接受並排在後面', () => {
    const activity = answeringActivity();
    activity.submit({ group: 3, questionNumber: 1, answer: 'CPU' });
    const late = activity.submit({ group: 1, questionNumber: 1, answer: 'GPU' });
    assert.equal(late.ok, true);
    const list = activity.submissions.get(1);
    assert.deepEqual(list.map((s) => s.group), [3, 1]);
    assert.equal(list[0].answer, 'CPU');
  });

  test('各題獨立判定', () => {
    const activity = answeringActivity();
    activity.submit({ group: 3, questionNumber: 1, answer: 'A' });
    activity.submit({ group: 1, questionNumber: 2, answer: 'B' });
    activity.submit({ group: 1, questionNumber: 1, answer: 'C' });
    activity.submit({ group: 3, questionNumber: 2, answer: 'D' });
    assert.equal(activity.submissions.get(1)[0].group, 3);
    assert.equal(activity.submissions.get(2)[0].group, 1);
  });

  test('勝者不會被之後的送出取代', () => {
    const activity = answeringActivity();
    activity.submit({ group: 5, questionNumber: 4, answer: 'first' });
    for (const g of [1, 2, 3, 4, 6]) activity.submit({ group: g, questionNumber: 4, answer: `g${g}` });
    const list = activity.submissions.get(4);
    assert.equal(list.length, 6);
    assert.deepEqual(list[0], { ...list[0], group: 5, answer: 'first' });
  });

  test('30 組依序送同一題：恰一個勝者且為第一筆，每組各一筆', () => {
    const activity = answeringActivity({ groupCount: 30 });
    const order = Array.from({ length: 30 }, (_, i) => ((i * 7) % 30) + 1); // 打亂的送出順序
    for (const g of order) {
      assert.equal(activity.submit({ group: g, questionNumber: 1, answer: `第${g}組` }).ok, true);
      assert.equal(activity.submit({ group: g, questionNumber: 1, answer: 'again' }).error.code, 'ALREADY_SUBMITTED');
    }
    const list = activity.submissions.get(1);
    assert.equal(list.length, 30);
    assert.deepEqual(list.map((s) => s.group), order);
    assert.equal(new Set(list.map((s) => s.group)).size, 30);
    assert.equal(list[0].group, order[0]);
  });

  test('勝出與後到的回傳結構完全相同（不透露勝負）', () => {
    const activity = answeringActivity();
    const win = activity.submit({ group: 3, questionNumber: 1, answer: 'X' });
    const late = activity.submit({ group: 5, questionNumber: 1, answer: 'X' });
    assert.deepEqual(win, late);
    assert.deepEqual(Object.keys(win.data).sort(), ['answer', 'questionNumber']);
  });
});

// ---------------------------------------------------------------------------
// US2：getResults / getExportData（T016）
// ---------------------------------------------------------------------------
describe('US2 getResults / getExportData', () => {
  test('未結束時回傳 null', () => {
    const notImported = new Activity();
    const ready = new Activity();
    ready.setGroupCount(2);
    ready.importSheet({ sheet: SHEET, questions: questionsOf(SIX) });
    const answering = answeringActivity();
    answering.submit({ group: 1, questionNumber: 1, answer: 'A' });
    for (const activity of [notImported, ready, answering]) {
      assert.equal(activity.getResults(), null, activity.phase);
      assert.equal(activity.getExportData(), null, activity.phase);
    }
  });

  function endedActivity() {
    const activity = answeringActivity({ questions: [1, 2, 3, 4] });
    activity.submit({ group: 3, questionNumber: 1, answer: 'CPU' });
    activity.submit({ group: 1, questionNumber: 1, answer: 'GPU' });
    activity.submit({ group: 1, questionNumber: 2, answer: '0' });
    activity.submit({ group: 2, questionNumber: 4, answer: 'IP' });
    activity.end();
    return activity;
  }

  test('getResults：依題目順序，勝者為第一筆，無人作答為 null', () => {
    assert.deepEqual(endedActivity().getResults(), [
      { number: 1, winner: { group: 3, answer: 'CPU' } },
      { number: 2, winner: { group: 1, answer: '0' } },
      { number: 3, winner: null },
      { number: 4, winner: { group: 2, answer: 'IP' } },
    ]);
  });

  test('getExportData：只含有勝者的題目與其作答格，不含後到答案', () => {
    assert.deepEqual(endedActivity().getExportData(), {
      sheet: { spreadsheetId: 'sheet-id', sheetId: 0, sheetTitle: '學習單' },
      cells: [
        { answerCell: { row: 4, col: 6 }, answer: 'CPU' },
        { answerCell: { row: 6, col: 6 }, answer: '0' },
        { answerCell: { row: 10, col: 6 }, answer: 'IP' },
      ],
    });
  });

  test('沒有任何作答時：結果全為 null，匯出 cells 為空', () => {
    const activity = answeringActivity({ questions: [1, 2] });
    activity.end();
    assert.deepEqual(activity.getResults(), [{ number: 1, winner: null }, { number: 2, winner: null }]);
    assert.deepEqual(activity.getExportData().cells, []);
  });

  test('修改回傳值不影響內部狀態', () => {
    const activity = endedActivity();
    const results = activity.getResults();
    results[0].winner.answer = 'hacked';
    const exp = activity.getExportData();
    exp.sheet.sheetTitle = 'hacked';
    exp.cells[0].answerCell.row = 999;
    exp.cells[0].answer = 'hacked';
    assert.equal(activity.getResults()[0].winner.answer, 'CPU');
    assert.equal(activity.getExportData().sheet.sheetTitle, '學習單');
    assert.deepEqual(activity.getExportData().cells[0], { answerCell: { row: 4, col: 6 }, answer: 'CPU' });
  });
});

// ---------------------------------------------------------------------------
// US3：可見範圍（T018）
// ---------------------------------------------------------------------------
describe('US3 結束前學生看不到其他組', () => {
  test('第 3 組搶下第 1 題後，第 2 組收到的資料不含第 3 組任何資訊', () => {
    const { activity, ctx } = setup();
    const s3 = studentSocket(ctx, 3);
    s3.trigger('student:submit', { questionNumber: 1, answer: '第三組的秘密答案' });

    const s2 = new FakeSocket('s2', { role: 'student', group: 2 });
    buzz.registerSocket(s2, ctx);
    buzz.emitState(s2, { role: 'student', group: 2 }, ctx);
    const ack = s2.trigger('student:submit', { questionNumber: 1, answer: 'B' });
    buzz.emitState(s2, { role: 'student', group: 2 }, ctx);

    const everything = JSON.stringify({ emitted: s2.emitted, ack });
    assert.ok(!everything.includes('第三組的秘密答案'));
    assert.ok(!/"group":3/.test(everything));
    assert.deepEqual(s2.events('group:state').at(-1), { group: 2, submissions: [{ questionNumber: 1, answer: 'B' }] });
    assert.equal(s2.events('teacher:state').length, 0);
    assert.equal(activity.submissions.get(1)[0].group, 3);
  });

  test('第 2 組送出已被搶走的題目，ack 與無人送過時完全相同', () => {
    const { ctx: c1 } = setup();
    const first = studentSocket(c1, 2).trigger('student:submit', { questionNumber: 1, answer: 'B' });

    const { ctx: c2 } = setup();
    studentSocket(c2, 3).trigger('student:submit', { questionNumber: 1, answer: 'A' });
    const late = studentSocket(c2, 2).trigger('student:submit', { questionNumber: 1, answer: 'B' });

    assert.deepEqual(late, first);
  });

  test('guest 與未選組學生收不到任何作答資料', () => {
    const { activity, ctx } = setup();
    activity.submit({ group: 1, questionNumber: 1, answer: 'A' });
    for (const audience of [{ role: 'guest', group: null }, { role: 'student', group: null }]) {
      const s = new FakeSocket('x', audience);
      buzz.emitState(s, audience, ctx);
      assert.deepEqual(s.emitted, [], audience.role);
    }
  });
});

// ---------------------------------------------------------------------------
// US3：推送對象（T019）
// ---------------------------------------------------------------------------
describe('US3 推送對象', () => {
  test('多組送出：每次只推送給老師與送出者的組別，從不 publishAll', () => {
    const { ctx } = setup();
    for (const g of [3, 5, 1]) studentSocket(ctx, g).trigger('student:submit', { questionNumber: 1, answer: `g${g}` });
    assert.deepEqual(ctx.calls, [
      ['publishTeacher'], ['publishGroup', 3],
      ['publishTeacher'], ['publishGroup', 5],
      ['publishTeacher'], ['publishGroup', 1],
    ]);
    assert.ok(!ctx.calls.some(([name]) => name === 'publishAll'));
  });
});

// ---------------------------------------------------------------------------
// US4：getTeacherState（T021）
// ---------------------------------------------------------------------------
describe('US4 getTeacherState', () => {
  test('依題目順序列出所有題目，每題依接收順序；無作答為空陣列', () => {
    const activity = answeringActivity({ questions: [1, 2, 3] });
    activity.submit({ group: 3, questionNumber: 1, answer: 'CPU' });
    activity.submit({ group: 5, questionNumber: 1, answer: 'GPU' });
    activity.submit({ group: 1, questionNumber: 3, answer: 'IP' });
    const state = activity.getTeacherState();
    assert.deepEqual(state.questions.map((q) => q.number), [1, 2, 3]);
    assert.deepEqual(state.questions[0].submissions.map((s) => [s.group, s.answer]), [[3, 'CPU'], [5, 'GPU']]);
    assert.deepEqual(state.questions[1].submissions, []);
    assert.equal(typeof state.questions[0].submissions[0].receivedAt, 'number');
  });

  test('未匯入時 questions 為空', () => {
    assert.deepEqual(new Activity().getTeacherState(), { questions: [] });
  });

  test('回傳複本', () => {
    const activity = answeringActivity({ questions: [1] });
    activity.submit({ group: 1, questionNumber: 1, answer: 'A' });
    const s = activity.getTeacherState();
    s.questions[0].submissions[0].answer = 'hacked';
    s.questions[0].submissions.push({ group: 9, answer: 'x', receivedAt: 0 });
    s.questions.push({ number: 99, submissions: [] });
    assert.deepEqual(activity.getTeacherState().questions.length, 1);
    assert.deepEqual(activity.getTeacherState().questions[0].submissions.map((x) => x.answer), ['A']);
  });
});

// ---------------------------------------------------------------------------
// US4：老師推送（T022）
// ---------------------------------------------------------------------------
describe('US4 teacher:state 推送', () => {
  test('老師收到 teacher:state，不收到 group:state', () => {
    const { activity, ctx } = setup();
    activity.submit({ group: 2, questionNumber: 1, answer: 'A' });
    const t = new FakeSocket('t', { role: 'teacher', group: null });
    buzz.emitState(t, { role: 'teacher', group: null }, ctx);
    assert.equal(t.events('group:state').length, 0);
    const [state] = t.events('teacher:state');
    assert.deepEqual(state, activity.getTeacherState());
  });

  test('結束後仍送出 teacher:state 並保留所有作答（含後到）', () => {
    const { activity, ctx } = setup();
    activity.submit({ group: 2, questionNumber: 1, answer: 'A' });
    activity.submit({ group: 4, questionNumber: 1, answer: 'B' });
    activity.end();
    const t = new FakeSocket('t', { role: 'teacher', group: null });
    buzz.emitState(t, { role: 'teacher', group: null }, ctx);
    const [state] = t.events('teacher:state');
    assert.deepEqual(state.questions[0].submissions.map((s) => s.group), [2, 4]);
  });
});
