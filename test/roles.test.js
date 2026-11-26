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
