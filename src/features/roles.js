'use strict';

/**
 * 001：角色、組數、選組與階段同步的伺服器端接線。
 *
 * - 事件依 docs/interfaces.md 7.1；回傳格式依第 3 節。
 * - socket.data.role / socket.data.group 只由本模組寫入（interfaces 5.1）。
 * - emitState 送出 phase；送出前先讓超出組數範圍的學生退出（research R5）。
 */

const { ok, fail } = require('../activity');

const MESSAGES = Object.freeze({
  INVALID_INPUT: '傳送的資料格式不正確，請重新整理頁面後再試一次。',
  INTERNAL_ERROR: '系統發生錯誤，請稍後再試。',
  NOT_TEACHER: '只有老師端可以執行此操作，請從入口頁選擇「老師」進入。',
  GROUP_COUNT_NOT_SET: '老師尚未開放選組，請稍候。',
  invalidGroup: (n) => `組別必須介於第 1 組到第 ${n} 組，請重新選擇。`,
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 註冊事件並套用共用規則：
 * - 最後一個參數不是函式（沒有 ack）→ 忽略
 * - payload 不是物件 → INVALID_INPUT
 * - 非預期例外 → INTERNAL_ERROR（log 只記事件名稱與錯誤類型，不記 payload；research R9）
 */
function handle(socket, event, fn) {
  socket.on(event, (...args) => {
    const ack = args[args.length - 1];
    if (typeof ack !== 'function') return;
    const payload = args.length >= 2 ? args[0] : undefined;
    if (!isPlainObject(payload)) {
      ack(fail('INVALID_INPUT', MESSAGES.INVALID_INPUT));
      return;
    }
    try {
      fn(payload, ack);
    } catch (err) {
      console.error(`[roles] 處理 ${event} 時發生非預期錯誤：${err && err.name}`);
      ack(fail('INTERNAL_ERROR', MESSAGES.INTERNAL_ERROR));
    }
  });
}

/** 老師操作的前置檢查；這只是防止誤用，不是身分驗證（FR-004） */
function requireTeacher(socket) {
  if (socket.data.role === 'teacher') return null;
  return fail('NOT_TEACHER', MESSAGES.NOT_TEACHER);
}

/** 離開目前的 group room 並清除組別 */
function leaveGroup(socket) {
  if (socket.data.group !== null && socket.data.group !== undefined) {
    socket.leave(`group:${socket.data.group}`);
  }
  socket.data.group = null;
}

/** 學生組別超出目前組數（或組數未設定）時退出（research R5、FR-012） */
function evictIfOutOfRange(socket, snapshot) {
  if (socket.data.role !== 'student' || socket.data.group === null) return;
  if (snapshot.groupCount === null || socket.data.group > snapshot.groupCount) {
    leaveGroup(socket);
  }
}

/** 老師事件：檢查身分 → 呼叫 Activity → ack → 成功時推送給所有人 */
function teacherAction(socket, ctx, event, run, needs) {
  handle(socket, event, (payload, ack) => {
    if (needs && !(needs in payload)) {
      ack(fail('INVALID_INPUT', MESSAGES.INVALID_INPUT));
      return;
    }
    const denied = requireTeacher(socket);
    if (denied) {
      ack(denied);
      return;
    }
    const result = run(payload);
    ack(result);
    if (result.ok) ctx.publishAll();
  });
}

function registerSocket(socket, ctx) {
  const { activity } = ctx;

  handle(socket, 'teacher:join', (payload, ack) => {
    leaveGroup(socket);
    socket.data.role = 'teacher';
    socket.join('teacher');
    ack(ok({}));
    ctx.emitTo(socket);
  });

  // 任何階段都可選組，只要組數已設定且組別在 1..N（FR-011）
  handle(socket, 'student:joinGroup', (payload, ack) => {
    if (!('group' in payload)) {
      ack(fail('INVALID_INPUT', MESSAGES.INVALID_INPUT));
      return;
    }
    const { groupCount } = activity.getPhaseSnapshot();
    if (groupCount === null) {
      ack(fail('GROUP_COUNT_NOT_SET', MESSAGES.GROUP_COUNT_NOT_SET));
      return;
    }
    const group = payload.group;
    if (!Number.isInteger(group) || group < 1 || group > groupCount) {
      ack(fail('INVALID_GROUP', MESSAGES.invalidGroup(groupCount)));
      return;
    }
    leaveGroup(socket);
    socket.leave('teacher');
    socket.data.role = 'student';
    socket.data.group = group;
    socket.join(`group:${group}`);
    ack(ok({ group }));
    ctx.emitTo(socket);
  });

  teacherAction(socket, ctx, 'teacher:setGroupCount', (p) => activity.setGroupCount(p.count), 'count');
  teacherAction(socket, ctx, 'teacher:start', () => activity.start());
  teacherAction(socket, ctx, 'teacher:end', () => activity.end());
}

function emitState(socket, audience, ctx) {
  const snapshot = ctx.activity.getPhaseSnapshot();
  evictIfOutOfRange(socket, snapshot);
  socket.emit('phase', snapshot);
}

module.exports = { registerSocket, emitState };
