/*
 * 老師端作答監看區（003 主責）：#monitor-section
 * - 只使用 001 提供的 window.app，不自行呼叫 io()。
 * - 顯示條件：搶答中、已結束。
 * - 每題醒目顯示勝出組別與答案；後到答案以 <details> 收合（Clarifications 2026-11-27）。
 * - 老師已展開的題目在重繪時保持展開（FR-016a）。
 * - 使用者文字一律以 textContent 顯示（FR-023）。
 * 介面：docs/interfaces.md 2.3、2.4、7.2；specs/003-buzz-answering/contracts/frontend.md。
 */
(function () {
  'use strict';

  var app = window.app;
  if (!app) return;

  var section = document.getElementById('monitor-section');
  var title = document.createElement('h2');
  title.textContent = '作答狀況';
  var list = document.createElement('div');
  list.className = 'monitor-list';
  section.appendChild(title);
  section.appendChild(list);

  /** 最近一次 teacher:state（data-model 第 5 節） */
  var latest = null;
  /** 老師已展開後到答案的題號 */
  var expanded = new Set();

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderQuestion(q) {
    var block = el('div', 'monitor-question');
    block.appendChild(el('h3', 'monitor-number', '第 ' + q.number + ' 題'));

    var subs = q.submissions;
    if (subs.length === 0) {
      block.appendChild(el('p', 'monitor-empty', '尚無作答'));
      return block;
    }

    var winner = el('div', 'monitor-winner');
    var head = el('div', 'monitor-winner-head');
    head.appendChild(el('span', 'monitor-badge', '勝出'));
    head.appendChild(el('strong', null, '第 ' + subs[0].group + ' 組'));
    winner.appendChild(head);
    winner.appendChild(el('div', 'monitor-answer', subs[0].answer));
    block.appendChild(winner);

    if (subs.length > 1) {
      var details = el('details', 'monitor-late');
      details.open = expanded.has(q.number);
      details.appendChild(el('summary', null, '另有 ' + (subs.length - 1) + ' 組作答'));
      var ol = el('ol');
      for (var i = 1; i < subs.length; i += 1) {
        ol.appendChild(el('li', null, '第 ' + (i + 1) + ' 位：第 ' + subs[i].group + ' 組 — ' + subs[i].answer));
      }
      details.appendChild(ol);
      details.addEventListener('toggle', function () {
        if (details.open) expanded.add(q.number);
        else expanded.delete(q.number);
      });
      block.appendChild(details);
    }
    return block;
  }

  function render() {
    var p = app.state.phase;
    var show = !!p && (p.phase === 'ANSWERING' || p.phase === 'ENDED');
    section.hidden = !show;
    if (!show) return;

    list.textContent = '';
    var questions = latest ? latest.questions : [];
    if (questions.length === 0) {
      list.appendChild(el('p', 'monitor-empty', '尚無題目'));
      return;
    }
    questions.forEach(function (q) {
      list.appendChild(renderQuestion(q));
    });
  }

  app.socket.on('teacher:state', function (state) {
    latest = state;
    render();
  });

  // teacher.js 先註冊 phase，所以這裡執行時 app.state.phase 已更新
  app.socket.on('phase', render);
})();
