'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const roles = require('../src/features/roles');
const { Activity } = require('../src/activity');

// ---------------------------------------------------------------------------
// 測試工具
// ---------------------------------------------------------------------------
/**
 * 測試用的假 Socket.IO 連線：記錄 join / leave / emit，並可觸發已註冊的事件。
 */
class FakeSocket {
  constructor(id = 'sock-1') {
    this.id = id;
    this.data = {};
    this.rooms = new Set([id]);
    this.handlers = new Map();
    this.emitted = [];
  }

  on(event, handler) {
    this.handlers.set(event, handler);
  }

  join(room) {
    this.rooms.add(room);
  }

  leave(room) {
    this.rooms.delete(room);
  }

  emit(event, payload) {
    this.emitted.push({ event, payload });
  }

  /** 送出事件並取得 ack 結果（處理器為同步，ack 會立即被呼叫） */
  trigger(event, payload) {
    const handler = this.handlers.get(event);
    if (!handler) throw new Error(`事件 ${event} 未註冊`);
    let result;
    let called = 0;
    handler(payload, (res) => {
      called += 1;
      result = res;
    });
    if (called !== 1) throw new Error(`ack 被呼叫 ${called} 次`);
    return result;
  }

  /** 送出不帶 ack 的事件 */
  triggerWithoutAck(event, ...args) {
    this.handlers.get(event)(...args);
  }

  /** 最後一次收到的指定事件 payload */
  last(event) {
    const found = this.emitted.filter((e) => e.event === event);
    return found.length ? found[found.length - 1].payload : undefined;
  }
}

/**
 * 測試用的假 ctx：含真的 Activity，記錄 publishAll 次數與 emitTo 對象。
 * emitTo 會實際呼叫 roles.emitState，讓假 socket 收到 phase。
 */
function createFakeCtx(activity, roles) {
  const ctx = {
    activity,
    publishAllCount: 0,
    emitToCalls: [],
    publishAll() {
      ctx.publishAllCount += 1;
    },
    publishTeacher() {},
    publishGroup() {},
    emitTo(socket) {
      ctx.emitToCalls.push(socket);
      roles.emitState(socket, { role: socket.data.role, group: socket.data.group }, ctx);
    },
  };
  return ctx;
}

/** 建立已連線（guest）的假 socket，並註冊 roles 事件 */
function connect(roles, ctx, id) {
  const socket = new FakeSocket(id);
  socket.data = { role: 'guest', group: null };
  roles.registerSocket(socket, ctx);
  return socket;
}

function setup() {
  const activity = new Activity();
  const ctx = createFakeCtx(activity, roles);
  return { activity, ctx };
}

// ---------------------------------------------------------------------------
// 共用事件處理行為（T010）
// ---------------------------------------------------------------------------
describe('roles 共用事件處理', () => {
  test('沒有 ack 的事件直接忽略，不拋錯也不改狀態', () => {
    const { activity, ctx } = setup();
    const socket = connect(roles, ctx);
    assert.doesNotThrow(() => socket.triggerWithoutAck('teacher:join', {}));
    assert.doesNotThrow(() => socket.triggerWithoutAck('teacher:join'));
    assert.equal(socket.data.role, 'guest');
    assert.equal(activity.getPhaseSnapshot().phase, 'NOT_IMPORTED');
  });

  test('payload 為 null、字串或陣列時回傳 INVALID_INPUT', () => {
    const { ctx } = setup();
    const socket = connect(roles, ctx);
    for (const bad of [null, 'x', 42, []]) {
      const res = socket.trigger('teacher:join', bad);
      assert.equal(res.ok, false);
      assert.equal(res.error.code, 'INVALID_INPUT');
    }
    assert.equal(socket.data.role, 'guest');
  });

  test('處理器發生非預期例外時回傳 INTERNAL_ERROR', (t) => {
    const { activity, ctx } = setup();
    const socket = connect(roles, ctx);
    socket.trigger('teacher:join', {});
    activity.start = () => {
      throw new TypeError('boom');
    };
    t.mock.method(console, 'error', () => {});
    const res = socket.trigger('teacher:start', {});
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'INTERNAL_ERROR');
    assert.equal(ctx.publishAllCount, 0);
  });

  test('emitState 送出 phase 快照', () => {
    const { ctx } = setup();
    const socket = connect(roles, ctx);
    roles.emitState(socket, { role: 'guest', group: null }, ctx);
    assert.deepEqual(socket.last('phase'), { phase: 'NOT_IMPORTED', groupCount: null, questionNumbers: [] });
  });
});

// ---------------------------------------------------------------------------
// US1：以角色進入系統（T013）
// ---------------------------------------------------------------------------
describe('US1 老師加入與老師權限', () => {
  test('teacher:join 成功：設定角色、加入 teacher room、ack 後收到 phase', () => {
    const { ctx } = setup();
    const socket = connect(roles, ctx);
    const res = socket.trigger('teacher:join', {});
    assert.deepEqual(res, { ok: true, data: {} });
    assert.equal(socket.data.role, 'teacher');
    assert.equal(socket.data.group, null);
    assert.ok(socket.rooms.has('teacher'));
    assert.deepEqual(ctx.emitToCalls, [socket]);
    assert.equal(socket.last('phase').phase, 'NOT_IMPORTED');
  });

  test('學生分頁改以老師加入時，離開原本的 group room', () => {
    const { activity, ctx } = setup();
    activity.groupCount = 3;
    const socket = connect(roles, ctx);
    socket.data = { role: 'student', group: 2 };
    socket.join('group:2');
    socket.trigger('teacher:join', {});
    assert.ok(!socket.rooms.has('group:2'));
    assert.equal(socket.data.group, null);
  });

  test('未以老師加入的連線執行老師操作 → NOT_TEACHER，狀態不變', () => {
    const { activity, ctx } = setup();
    const socket = connect(roles, ctx);
    const before = activity.getPhaseSnapshot();
    for (const [event, payload] of [
      ['teacher:start', {}],
      ['teacher:end', {}],
      ['teacher:setGroupCount', { count: 3 }],
    ]) {
      const res = socket.trigger(event, payload);
      assert.equal(res.ok, false, event);
      assert.equal(res.error.code, 'NOT_TEACHER', event);
      assert.match(res.error.message, /老師/);
    }
    assert.deepEqual(activity.getPhaseSnapshot(), before);
    assert.equal(ctx.publishAllCount, 0);
  });
});

// ---------------------------------------------------------------------------
// US2：組數設定與選組（T021）
// ---------------------------------------------------------------------------
function teacherSocket(ctx, id = 'teacher') {
  const socket = connect(roles, ctx, id);
  socket.trigger('teacher:join', {});
  return socket;
}

describe('US2 teacher:setGroupCount', () => {
  test('缺少 count 欄位 → INVALID_INPUT', () => {
    const { ctx } = setup();
    const teacher = teacherSocket(ctx);
    assert.equal(teacher.trigger('teacher:setGroupCount', {}).error.code, 'INVALID_INPUT');
  });

  test('成功時 ack 後呼叫 publishAll 一次', () => {
    const { activity, ctx } = setup();
    const teacher = teacherSocket(ctx);
    const res = teacher.trigger('teacher:setGroupCount', { count: 6 });
    assert.deepEqual(res, { ok: true, data: { groupCount: 6 } });
    assert.equal(ctx.publishAllCount, 1);
    assert.equal(activity.getPhaseSnapshot().groupCount, 6);
  });

  test('失敗時不呼叫 publishAll', () => {
    const { ctx } = setup();
    const teacher = teacherSocket(ctx);
    assert.equal(teacher.trigger('teacher:setGroupCount', { count: 0 }).error.code, 'INVALID_GROUP_COUNT');
    assert.equal(ctx.publishAllCount, 0);
  });
});

describe('US2 student:joinGroup', () => {
  test('缺少 group 欄位 → INVALID_INPUT', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const student = connect(roles, ctx);
    assert.equal(student.trigger('student:joinGroup', {}).error.code, 'INVALID_INPUT');
  });

  test('組數未設定 → GROUP_COUNT_NOT_SET', () => {
    const { ctx } = setup();
    const student = connect(roles, ctx);
    const res = student.trigger('student:joinGroup', { group: 1 });
    assert.equal(res.error.code, 'GROUP_COUNT_NOT_SET');
    assert.equal(student.data.role, 'guest');
  });

  test('組別超出 1..N 或不是整數 → INVALID_GROUP，訊息含合法範圍', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const student = connect(roles, ctx);
    for (const bad of [0, 7, 2.5, '3', -1]) {
      const res = student.trigger('student:joinGroup', { group: bad });
      assert.equal(res.error.code, 'INVALID_GROUP', String(bad));
      assert.match(res.error.message, /第 1 組到第 6 組/);
    }
    assert.equal(student.data.group, null);
  });

  test('成功：設定為學生、加入 group room、ack 後收到 phase', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const student = connect(roles, ctx);
    const res = student.trigger('student:joinGroup', { group: 3 });
    assert.deepEqual(res, { ok: true, data: { group: 3 } });
    assert.deepEqual(student.data, { role: 'student', group: 3 });
    assert.ok(student.rooms.has('group:3'));
    assert.deepEqual(ctx.emitToCalls, [student]);
    assert.equal(student.last('phase').groupCount, 6);
  });

  test('重新選組時離開原本的 room', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const student = connect(roles, ctx);
    student.trigger('student:joinGroup', { group: 3 });
    student.trigger('student:joinGroup', { group: 5 });
    assert.ok(!student.rooms.has('group:3'));
    assert.ok(student.rooms.has('group:5'));
  });

  test('老師分頁改選組時離開 teacher room', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const socket = teacherSocket(ctx);
    socket.trigger('student:joinGroup', { group: 2 });
    assert.ok(!socket.rooms.has('teacher'));
    assert.equal(socket.data.role, 'student');
  });

  test('已結束階段仍可選組（Clarifications Q2）', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(3);
    activity.importSheet({
      sheet: { spreadsheetId: 'x', sheetId: 0, sheetTitle: 'S' },
      questions: [{ number: 1, answerCell: { row: 4, col: 6 } }],
    });
    activity.start();
    activity.end();
    const student = connect(roles, ctx);
    assert.equal(student.trigger('student:joinGroup', { group: 2 }).ok, true);
  });

  test('組數由 6 改為 4：第 5 組學生在 emitState 中退出，第 3 組不受影響', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(6);
    const s5 = connect(roles, ctx, 's5');
    const s3 = connect(roles, ctx, 's3');
    s5.trigger('student:joinGroup', { group: 5 });
    s3.trigger('student:joinGroup', { group: 3 });

    activity.setGroupCount(4);
    for (const s of [s5, s3]) roles.emitState(s, { role: s.data.role, group: s.data.group }, ctx);

    assert.equal(s5.data.group, null);
    assert.ok(!s5.rooms.has('group:5'));
    assert.equal(s5.last('phase').groupCount, 4);
    assert.equal(s3.data.group, 3);
    assert.ok(s3.rooms.has('group:3'));
  });
});

// ---------------------------------------------------------------------------
// US3：開始與結束事件（T032）
// ---------------------------------------------------------------------------
describe('US3 teacher:start / teacher:end', () => {
  function readyActivity(ctx) {
    ctx.activity.setGroupCount(3);
    ctx.activity.importSheet({
      sheet: { spreadsheetId: 'x', sheetId: 0, sheetTitle: 'S' },
      questions: [{ number: 1, answerCell: { row: 4, col: 6 } }],
    });
  }

  test('成功時 ack 後呼叫 publishAll 一次', () => {
    const { activity, ctx } = setup();
    readyActivity(ctx);
    const teacher = teacherSocket(ctx);

    assert.deepEqual(teacher.trigger('teacher:start', {}), { ok: true, data: {} });
    assert.equal(activity.getPhaseSnapshot().phase, 'ANSWERING');
    assert.equal(ctx.publishAllCount, 1);

    assert.deepEqual(teacher.trigger('teacher:end', {}), { ok: true, data: {} });
    assert.equal(activity.getPhaseSnapshot().phase, 'ENDED');
    assert.equal(ctx.publishAllCount, 2);
  });

  test('Activity 拒絕時 ack 帶相同的 error，且不呼叫 publishAll', () => {
    const { activity, ctx } = setup();
    const teacher = teacherSocket(ctx);

    const start = teacher.trigger('teacher:start', {});
    assert.deepEqual(start, activity.start());
    assert.equal(start.error.code, 'INVALID_PHASE');

    const end = teacher.trigger('teacher:end', {});
    assert.equal(end.error.code, 'INVALID_PHASE');
    assert.equal(ctx.publishAllCount, 0);
    assert.equal(activity.getPhaseSnapshot().phase, 'NOT_IMPORTED');
  });
});

// ---------------------------------------------------------------------------
// US4：phase 推送內容（T038）
// ---------------------------------------------------------------------------
describe('US4 phase payload 可見範圍', () => {
  test('phase 只含 phase、groupCount、questionNumbers，不含 sheet、座標或作答', () => {
    const { activity, ctx } = setup();
    activity.setGroupCount(2);
    activity.importSheet({
      sheet: { spreadsheetId: 'secret-id', sheetId: 0, sheetTitle: 'S' },
      questions: [{ number: 1, answerCell: { row: 4, col: 6 } }],
    });
    activity.submissions.set(1, [{ group: 1, answer: '答案', receivedAt: 1 }]);
    const student = connect(roles, ctx);
    student.trigger('student:joinGroup', { group: 2 });

    const payload = student.last('phase');
    assert.deepEqual(Object.keys(payload).sort(), ['groupCount', 'phase', 'questionNumbers']);
    const text = JSON.stringify(payload);
    assert.ok(!text.includes('secret-id'));
    assert.ok(!text.includes('答案'));
    assert.ok(!text.includes('answerCell'));
  });
});
