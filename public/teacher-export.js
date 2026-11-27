/*
 * 老師端匯出區（004 主責）：#export-section
 * - 只使用 001 提供的 window.app，不自行呼叫 io()。
 * - 只在已結束階段顯示；按下後先確認（匯出會覆蓋填空格內容，FR-008a）。
 * 介面：docs/interfaces.md 2.3、2.4、8；specs/004-results-export/contracts/frontend.md。
 */
(function () {
  'use strict';

  var app = window.app;
  if (!app) return;

  var CONFIRM = '匯出會覆蓋有勝出答案的題目在講義上的填空格內容，確定要匯出嗎？';
  var section = document.getElementById('export-section');

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var button = el('button', null, '匯出到 Google Sheet');
  button.type = 'button';
  var message = el('p', 'export-message');
  message.setAttribute('role', 'status');
  message.hidden = true;

  section.appendChild(el('h2', null, '匯出'));
  section.appendChild(el('p', 'muted', '把勝出答案寫回匯入的講義。服務帳號需要該試算表的編輯權限。'));
  section.appendChild(button);
  section.appendChild(message);

  var CONNECTION_ERROR = '無法連線到伺服器，請確認伺服器仍在執行後再試。';
  var pending = false;

  // 訊息保留到下次匯出，老師可以邊看修正步驟邊操作
  function showMessage(kind, text) {
    message.className = 'export-message export-message-' + kind;
    message.textContent = text;
    message.hidden = false;
  }

  function render() {
    var p = app.state.phase;
    var ended = !!p && p.phase === 'ENDED';
    section.hidden = !ended;
    // 離開已結束階段（伺服器重啟）時清掉上一輪的訊息
    if (!ended) message.hidden = true;
    button.disabled = pending;
  }

  button.addEventListener('click', function () {
    if (pending) return;
    if (!window.confirm(CONFIRM)) return; // 取消則不送出
    pending = true;
    showMessage('pending', '匯出中…');
    render();

    fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      // 非 2xx 也解析 JSON，顯示伺服器給的原因
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (!body.ok) {
          showMessage('error', body.error.message);
          return;
        }
        var count = body.data.writtenCount;
        showMessage(
          'success',
          count === 0 ? '沒有任何題目有勝出答案，試算表未變更。' : '已寫入 ' + count + ' 題的答案。',
        );
      })
      .catch(function () {
        showMessage('error', CONNECTION_ERROR);
      })
      .finally(function () {
        pending = false;
        render();
      });
  });

  // teacher.js 先註冊 phase，所以這裡執行時 app.state.phase 已更新
  app.socket.on('phase', render);
})();
