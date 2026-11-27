/*
 * 老師端匯入區（002 主責）：#import-section
 * - 只使用 001 提供的 window.app，不自行呼叫 io()。
 * - 題號清單依 phase 顯示，重新整理後仍看得到（FR-004）。
 * - 收到 phase 時只更新清單與可用狀態，不清掉輸入中的網址。
 * 介面：docs/interfaces.md 2.3、2.4、8；specs/002-guided-notes-import/contracts/frontend.md。
 */
(function () {
  'use strict';

  var app = window.app;
  if (!app) return;

  var section = document.getElementById('import-section');

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var form = el('form', 'row import-form');
  var label = el('label', null, '試算表網址');
  label.htmlFor = 'import-url';
  var input = el('input');
  input.id = 'import-url';
  input.type = 'text';
  input.autocomplete = 'off';
  input.placeholder = 'https://docs.google.com/spreadsheets/d/…';
  var button = el('button', null, '匯入');
  button.type = 'submit';
  form.appendChild(label);
  form.appendChild(input);
  form.appendChild(button);

  var message = el('p', 'import-message');
  message.setAttribute('role', 'status');
  message.hidden = true;

  var listTitle = el('h3', 'import-list-title', '目前題目');
  var listEmpty = el('p', 'muted', '尚未匯入');
  var list = el('ul', 'import-list');

  section.appendChild(el('h2', null, '匯入 Guided Notes'));
  section.appendChild(el('p', 'muted', '請先把試算表共用給服務帳號，再貼上要匯入分頁的網址。'));
  var locked = el('p', 'muted', '搶答開始後不能匯入。');
  locked.hidden = true;

  section.appendChild(form);
  section.appendChild(locked);
  section.appendChild(message);
  section.appendChild(listTitle);
  section.appendChild(listEmpty);
  section.appendChild(list);

  var CONNECTION_ERROR = '無法連線到伺服器，請確認伺服器仍在執行後再試。';
  var pending = false;

  // 訊息固定顯示到下次匯入，老師可以邊看修正步驟邊操作（research R9）
  function showMessage(kind, text) {
    message.className = 'import-message import-message-' + kind;
    message.textContent = text;
    message.hidden = false;
  }

  function render() {
    var p = app.state.phase;
    section.hidden = !p;
    if (!p) return;

    // 依「當下」階段決定可否匯入；請求結束後也會走到這裡
    var started = p.phase === 'ANSWERING' || p.phase === 'ENDED';
    button.disabled = pending || started;
    input.disabled = pending || started;
    locked.hidden = !started;

    var numbers = p.questionNumbers;
    listTitle.textContent = numbers.length ? '目前題目（共 ' + numbers.length + ' 題）' : '目前題目';
    listEmpty.hidden = numbers.length > 0;
    list.textContent = '';
    numbers.forEach(function (n) {
      list.appendChild(el('li', null, '第 ' + n + ' 題'));
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (pending) return;
    pending = true;
    showMessage('pending', '匯入中…');
    render();

    fetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: input.value }),
    })
      // 非 2xx 也解析 JSON，顯示伺服器給的原因
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body.ok) showMessage('success', '匯入成功');
        else showMessage('error', body.error.message);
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
