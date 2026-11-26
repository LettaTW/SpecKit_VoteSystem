'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { createHub } = require('../src/server');
const { Activity } = require('../src/activity');

/** 只記錄 emit 的假連線 */
function fakeSocket(id, data = {}) {
  return { id, data: { ...data }, emitted: [], emit(event, payload) { this.emitted.push([event, payload]); } };
}

/** 建立 hub：sockets 為所有連線，rooms 為 room 名稱 → socket 陣列 */
function setup({ modules, sockets = [], rooms = {} }) {
  const calls = [];
  const hub = createHub({
    activity: new Activity(),
    modules,
    listAll: () => sockets,
    listRoom: (room) => rooms[room] || [],
  });
  return { hub, calls };
}

// ---------------------------------------------------------------------------
// publish 順序與 audience（T008）
// ---------------------------------------------------------------------------
describe('createHub 推送', () => {
  test('publishAll 對每個連線依模組順序呼叫 emitState', () => {
    const order = [];
    const mk = (name) => ({ emitState: (socket) => order.push(`${socket.id}:${name}`) });
    const sockets = [fakeSocket('s1', { role: 'teacher', group: null }), fakeSocket('s2', { role: 'student', group: 2 })];
    const { hub } = setup({ modules: [mk('roles'), mk('import'), mk('buzz')], sockets });

    hub.ctx.publishAll();

    assert.deepEqual(order, ['s1:roles', 's1:import', 's1:buzz', 's2:roles', 's2:import', 's2:buzz']);
  });

  test('每個模組呼叫前重新計算 audience', () => {
    const seen = [];
    const evictor = { emitState: (socket) => { socket.data.group = null; } };
    const observer = { emitState: (socket, audience) => seen.push(audience) };
    const socket = fakeSocket('s1', { role: 'student', group: 5 });
    const { hub } = setup({ modules: [evictor, observer], sockets: [socket] });

    hub.ctx.publishAll();

    assert.deepEqual(seen, [{ role: 'student', group: null }]);
  });

  test('模組可以省略任何函式', () => {
    const socket = fakeSocket('s1', { role: 'guest', group: null });
    const { hub } = setup({ modules: [{}, { emitState: () => {} }], sockets: [socket] });
    assert.doesNotThrow(() => hub.ctx.publishAll());
    assert.doesNotThrow(() => hub.connect(fakeSocket('s2')));
    assert.doesNotThrow(() => hub.registerRoutes({}));
  });

  test('ctx 提供 activity 與 emitTo', () => {
    const got = [];
    const socket = fakeSocket('s1', { role: 'guest', group: null });
    const { hub } = setup({ modules: [{ emitState: (s) => got.push(s.id) }] });
    assert.ok(hub.ctx.activity instanceof Activity);
    hub.ctx.emitTo(socket);
    assert.deepEqual(got, ['s1']);
  });
});

// ---------------------------------------------------------------------------
// US4：新連線與分 room 推送（T037）
// ---------------------------------------------------------------------------
describe('US4 新連線快照與 room 推送', () => {
  test('新連線在任何模組 emitState 前已是 guest，且立即收到 phase', () => {
    const seen = [];
    const roles = require('../src/features/roles');
    const observer = { emitState: (socket, audience) => seen.push({ ...audience }) };
    const { hub } = setup({ modules: [roles, observer] });
    const socket = fakeSocket('new');
    socket.on = () => {};

    hub.connect(socket);

    assert.deepEqual(seen, [{ role: 'guest', group: null }]);
    assert.deepEqual(socket.emitted[0], ['phase', { phase: 'NOT_IMPORTED', groupCount: null, questionNumbers: [] }]);
  });

  test('connect 先註冊各模組事件，再送出狀態', () => {
    const order = [];
    const mod = {
      registerSocket: () => order.push('register'),
      emitState: () => order.push('emit'),
    };
    const { hub } = setup({ modules: [mod] });
    hub.connect(fakeSocket('s'));
    assert.deepEqual(order, ['register', 'emit']);
  });

  test('publishTeacher 只送 teacher room；publishGroup(n) 只送 group:n room', () => {
    const got = [];
    const mod = { emitState: (socket) => got.push(socket.id) };
    const t = fakeSocket('t', { role: 'teacher', group: null });
    const g2 = fakeSocket('g2', { role: 'student', group: 2 });
    const g3 = fakeSocket('g3', { role: 'student', group: 3 });
    const { hub } = setup({
      modules: [mod],
      sockets: [t, g2, g3],
      rooms: { teacher: [t], 'group:2': [g2], 'group:3': [g3] },
    });

    hub.ctx.publishTeacher();
    assert.deepEqual(got, ['t']);

    got.length = 0;
    hub.ctx.publishGroup(2);
    assert.deepEqual(got, ['g2']);

    got.length = 0;
    hub.ctx.publishGroup(9);
    assert.deepEqual(got, []);
  });
});
