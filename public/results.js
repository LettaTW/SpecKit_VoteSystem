/*
 * 搶答結果（004 主責）：#results-section，老師端與學生端共用。
 * - 只使用 001 提供的 window.app，不自行呼叫 io()。
 * - 顯示條件：階段已結束、已收到 results，且為老師端或學生已選組（001 的決定）。
 * - 使用者輸入的文字一律以 textContent 顯示（FR-007）。
 * 介面：docs/interfaces.md 2.3、2.4、7.2；specs/004-results-export/contracts/frontend.md。
 */
(function () {
  'use strict';

  var app = window.app;
  if (!app) return;

  var section = document.getElementById('results-section');
  // 只有老師端有匯出區塊；老師端沒有組別
  var isTeacher = document.getElementById('export-section') !== null;
  var latest = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderRow(item) {
    var row = el('tr');
    var number = el('th', 'results-number', '第 ' + item.number + ' 題');
    number.scope = 'row';
    row.appendChild(number);
    if (item.winner === null) {
      var none = el('td', 'results-none', '無人作答');
      none.colSpan = 2;
      row.appendChild(none);
    } else {
      row.appendChild(el('td', 'results-group', '第 ' + item.winner.group + ' 組'));
      row.appendChild(el('td', 'results-answer', item.winner.answer));
    }
    return row;
  }

  function renderTable(results) {
    var table = el('table', 'results-table');
    var head = el('thead');
    var headRow = el('tr');
    ['題號', '勝出組別', '勝出答案'].forEach(function (label) {
      var th = el('th', null, label);
      th.scope = 'col';
      headRow.appendChild(th);
    });
    head.appendChild(headRow);
    var body = el('tbody');
    results.forEach(function (item) {
      body.appendChild(renderRow(item));
    });
    table.appendChild(head);
    table.appendChild(body);
    return table;
  }

  function render() {
    var p = app.state.phase;
    // 伺服器重啟等情況離開已結束階段時，丟掉舊結果
    if (p && p.phase !== 'ENDED') latest = null;
    var show = !!p && p.phase === 'ENDED' && latest !== null && (isTeacher || app.state.group !== null);
    section.hidden = !show;
    if (!show) return;

    section.textContent = '';
    section.appendChild(el('h2', null, '搶答結果'));
    section.appendChild(renderTable(latest));
  }

  app.socket.on('results', function (payload) {
    latest = payload.results;
    render();
  });

  // teacher.js／student.js 先註冊 phase，所以這裡執行時 app.state.phase 已更新
  app.socket.on('phase', render);
  window.addEventListener('group-changed', render);
})();
