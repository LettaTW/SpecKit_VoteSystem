'use strict';

/**
 * 003：作答送出與勝者判定的伺服器端接線（主責：子功能 003）。
 *
 * - 事件依 docs/interfaces.md 7.1；回傳格式依第 3 節。
 * - 組別一律取自 socket.data.group（由 001 寫入），payload 不帶組別。
 * - 送出成功只推送給老師與該組（interfaces 5.2），不得 publishAll。
 * - emitState 依 audience 過濾：老師收到 teacher:state、已選組學生只收到自己組的 group:state。
 */

const { fail } = require('../activity');

const MESSAGES = Object.freeze({
  INVALID_INPUT: '傳送的資料格式不正確，請重新整理頁面後再試一次。',
  INTERNAL_ERROR: '系統發生錯誤，請稍後再試。',
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 註冊事件並套用共用規則（與 001 roles.js 相同；research R3）：
 * - 沒有 ack → 忽略
 * - payload 不是物件 → INVALID_INPUT
 * - 非預期例外 → INTERNAL_ERROR（log 只記事件名稱與錯誤類型，不記 payload；research R8）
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
      console.error(`[buzz] 處理 ${event} 時發生非預期錯誤：${err && err.name}`);
      ack(fail('INTERNAL_ERROR', MESSAGES.INTERNAL_ERROR));
    }
  });
}

function registerSocket(socket, ctx) {
  handle(socket, 'student:submit', (payload, ack) => {
    const { questionNumber, answer } = payload;
    if (typeof questionNumber !== 'number' || typeof answer !== 'string') {
      ack(fail('INVALID_INPUT', MESSAGES.INVALID_INPUT));
      return;
    }
    const group = socket.data.group;
    const result = ctx.activity.submit({ group, questionNumber, answer });
    ack(result);
    if (result.ok) {
      // 只推送給老師與送出的組別；推送給其他組會讓人從時間點推知有人送出（interfaces 5.2）
      ctx.publishTeacher();
      ctx.publishGroup(group);
    }
  });
}

function emitState(socket, audience, ctx) {
  if (audience.role === 'teacher') {
    socket.emit('teacher:state', ctx.activity.getTeacherState());
  } else if (audience.role === 'student' && Number.isInteger(audience.group)) {
    socket.emit('group:state', ctx.activity.getGroupState(audience.group));
  }
}

module.exports = { registerSocket, emitState };
