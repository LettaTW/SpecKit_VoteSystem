/*
 * 學生端作答區（003 主責）：#answer-section
 * - 只使用 001 提供的 window.app（socket、state、showError），不自行呼叫 io()。
 * - 顯示條件：已選組且階段為搶答中。
 * - 題號清單不變時不重建 DOM，保留尚未送出的輸入（FR-022）。
 * - 送出不跳確認；按鈕或 Enter 送出，但輸入法組字中的 Enter 不算（research R6）。
 * - 使用者文字一律以 textContent 顯示（FR-023）。
 * 介面：docs/interfaces.md 2.3、2.4、7；specs/003-buzz-answering/contracts/frontend.md。
 */
(function () {
  'use strict';

  var app = window.app;
  if (!app) return;

  var section = document.getElementById('answer-section');
  var title = document.createElement('h2');
  title.textContent = '作答';
  var hint = document.createElement('p');
  hint.className = 'muted';
  hint.textContent = '每組每題只能送出一次，送出後不能修改。按「送出」或 Enter 送出。';
  var list = document.createElement('div');
  list.className = 'buzz-list';
  section.appendChild(title);
  section.appendChild(hint);
  section.appendChild(list);

  /** 題號 → 該列的 DOM 元素 */
  var rows = new Map();
  var renderedKey = null;
  /** 本組已送出的題號 → 答案（data-model 第 5 節） */
  var submitted = new Map();
  /** 送出中、等待 ack 的題號 */
  var pending = new Set();

  function isVisible() {
    var p = app.state.phase;
    return app.state.group !== null && !!p && p.phase === 'ANSWERING';
  }

  function buildRows(numbers) {
    var key = numbers.join(',');
    if (key === renderedKey) return;
    renderedKey = key;
    rows.clear();
    list.textContent = '';
    numbers.forEach(function (n) {
      var row = document.createElement('div');
      row.className = 'buzz-row';

      var label = document.createElement('label');
      label.className = 'buzz-number';
      label.textContent = '第 ' + n + ' 題';
      var inputId = 'buzz-input-' + n;
      label.htmlFor = inputId;

      var input = document.createElement('input');
      input.type = 'text';
      input.id = inputId;
      input.autocomplete = 'off';
      input.placeholder = '輸入答案';

      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = '送出';

      var status = document.createElement('span');
      status.className = 'buzz-status';

      button.addEventListener('click', function () {
        submit(n);
      });
      input.addEventListener('keydown', function (event) {
        // 輸入法選字時的 Enter 不送出（注音、倉頡等）
        if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        submit(n);
      });

      row.appendChild(label);
      row.appendChild(input);
      row.appendChild(button);
      row.appendChild(status);
      list.appendChild(row);
      rows.set(n, { row: row, input: input, button: button, status: status });
    });
  }

  function render() {
    if (!isVisible()) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    buildRows(app.state.phase.questionNumbers);

    rows.forEach(function (r, n) {
      if (submitted.has(n)) {
        r.row.classList.add('is-submitted');
        r.input.hidden = true;
        r.button.hidden = true;
        r.status.textContent = '已送出：' + submitted.get(n);
      } else {
        var busy = pending.has(n);
        r.row.classList.remove('is-submitted');
        r.input.hidden = false;
        r.button.hidden = false;
        r.input.disabled = busy;
        r.button.disabled = busy;
        r.status.textContent = busy ? '送出中…' : '';
      }
    });
  }

  function submit(n) {
    var r = rows.get(n);
    if (!r || pending.has(n) || submitted.has(n)) return;
    pending.add(n);
    render();
    app.socket.emit('student:submit', { questionNumber: n, answer: r.input.value }, function (res) {
      pending.delete(n);
      if (res && res.ok) {
        // 立即顯示已送出；之後的 group:state 以伺服器資料為準覆蓋
        submitted.set(res.data.questionNumber, res.data.answer);
        r.input.value = '';
        render();
      } else {
        render();
        app.showError(res && res.error);
        r.input.focus();
      }
    });
  }

  app.socket.on('group:state', function (payload) {
    if (!payload || payload.group !== app.state.group) return; // 重新選組時的過期資料
    submitted.clear();
    payload.submissions.forEach(function (s) {
      submitted.set(s.questionNumber, s.answer);
    });
    render();
  });

  // student.js 先註冊 phase，所以這裡執行時 app.state.phase 已更新
  app.socket.on('phase', render);

  window.addEventListener('group-changed', function () {
    submitted.clear();
    pending.clear();
    render();
  });
})();
