/*
 * 老師端（001 主責）：唯一的 Socket.IO 連線、window.app、組數設定、開始／結束搶答。
 * 其他功能的 JS（teacher-import.js 等）在本檔之後載入，透過 window.app 使用連線與狀態。
 * 介面：docs/interfaces.md 2.3、2.4、7.1；contracts/frontend.md。
 */
(function () {
  'use strict';

  var PHASE_LABELS = {
    NOT_IMPORTED: '未匯入',
    READY: '準備中',
    ANSWERING: '搶答中',
    ENDED: '已結束',
  };
  var END_CONFIRM = '結束後學生將無法再作答，確定要結束搶答嗎？';

  var socket = io();
  var errorBox = document.getElementById('error');
  var errorTimer = null;

  function showError(error) {
    errorBox.textContent = (error && error.message) || '發生未知的錯誤，請稍後再試。';
    errorBox.hidden = false;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(function () {
      errorBox.hidden = true;
    }, 6000);
  }

  window.app = {
    socket: socket,
    state: { phase: null, group: null },
    showError: showError,
  };

  // 最先註冊 phase，確保其他功能的監聽器執行時 app.state.phase 已更新
  socket.on('phase', function (payload) {
    window.app.state.phase = payload;
    render();
  });

  // 首次連線與每次重連都要重新加入（重連後 room 會消失）
  socket.on('connect', function () {
    socket.emit('teacher:join', {}, function (res) {
      if (!res.ok) showError(res.error);
    });
  });

  // ---- 組數設定（setup-section） ----
  var setupSection = document.getElementById('setup-section');
  var countForm = document.getElementById('group-count-form');
  var countInput = document.getElementById('group-count-input');
  var countSubmit = document.getElementById('group-count-submit');
  var countCurrent = document.getElementById('group-count-current');
  var countLocked = document.getElementById('group-count-locked');

  countForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var raw = countInput.value.trim();
    // 最終判斷在伺服器端（research R2）
    var count = raw === '' ? null : Number(raw);
    socket.emit('teacher:setGroupCount', { count: count }, function (res) {
      if (!res.ok) showError(res.error);
    });
  });

  // ---- 開始／結束（control-section） ----
  var controlSection = document.getElementById('control-section');
  var startButton = document.getElementById('start-button');
  var endButton = document.getElementById('end-button');
  var controlHint = document.getElementById('control-hint');
  var phaseLabel = document.getElementById('phase-label');

  startButton.addEventListener('click', function () {
    socket.emit('teacher:start', {}, function (res) {
      if (!res.ok) showError(res.error);
    });
  });

  endButton.addEventListener('click', function () {
    if (!window.confirm(END_CONFIRM)) return; // 取消則不送出（FR-019a）
    socket.emit('teacher:end', {}, function (res) {
      if (!res.ok) showError(res.error);
    });
  });

  function hintFor(p) {
    if (p.phase === 'NOT_IMPORTED') return '請先匯入題目。';
    if (p.phase === 'READY' && p.groupCount === null) return '請先設定組數，才能開始搶答。';
    if (p.phase === 'READY') return '準備就緒，可以開始搶答。';
    if (p.phase === 'ANSWERING') return '搶答進行中。';
    return '搶答已結束。';
  }

  // 只更新狀態相關的元素；不覆寫使用者正在輸入的內容（FR-024）
  function render() {
    var p = window.app.state.phase;
    if (!p) return;
    var locked = p.phase === 'ANSWERING' || p.phase === 'ENDED';

    phaseLabel.textContent = PHASE_LABELS[p.phase] || p.phase;

    setupSection.hidden = false;
    countCurrent.textContent = p.groupCount === null ? '未設定' : p.groupCount + ' 組';
    countInput.disabled = locked;
    countSubmit.disabled = locked;
    countLocked.hidden = !locked;

    controlSection.hidden = false;
    startButton.disabled = p.phase !== 'READY';
    endButton.disabled = p.phase !== 'ANSWERING';
    controlHint.textContent = hintFor(p);
  }
})();
