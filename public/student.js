/*
 * 學生端（001 主責）：唯一的 Socket.IO 連線、window.app、選組、等待畫面、記住組別。
 * 003（student-buzz.js）、004（results.js）在本檔之後載入，依 app.state 與
 * 'group-changed' 事件顯示自己的區塊。
 * 介面：docs/interfaces.md 2.3、2.4、7.1；contracts/frontend.md；research R7。
 */
(function () {
  'use strict';

  var PHASE_LABELS = {
    NOT_IMPORTED: '未匯入',
    READY: '準備中',
    ANSWERING: '搶答中',
    ENDED: '已結束',
  };
  var STORAGE_KEY = 'group';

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

  // ---- sessionStorage（以分頁為單位記住組別；不可用時視為沒有紀錄） ----
  function readStoredGroup() {
    try {
      var n = Number(sessionStorage.getItem(STORAGE_KEY));
      return Number.isInteger(n) && n >= 1 ? n : null;
    } catch (e) {
      return null;
    }
  }

  function writeStoredGroup(n) {
    try {
      sessionStorage.setItem(STORAGE_KEY, String(n));
    } catch (e) {
      /* 不支援時僅失去重新整理後自動加入的便利 */
    }
  }

  function clearStoredGroup() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* 同上 */
    }
  }

  function setGroup(n) {
    var changed = window.app.state.group !== n;
    window.app.state.group = n;
    if (n === null) clearStoredGroup();
    else writeStoredGroup(n);
    if (changed) window.dispatchEvent(new CustomEvent('group-changed'));
  }

  // 重新整理後等待自動加入結果時，先不顯示選組畫面，避免閃爍
  var rejoining = false;

  function joinGroup(n, onDone) {
    socket.emit('student:joinGroup', { group: n }, function (res) {
      if (res.ok) setGroup(n);
      onDone(res);
    });
  }

  // 最先註冊 phase，確保其他功能的監聽器執行時 app.state 已更新
  socket.on('phase', function (payload) {
    window.app.state.phase = payload;
    // 組數被調小或重設時，伺服器已讓本連線退出；前端同步清除（FR-012）
    var g = window.app.state.group;
    if (g !== null && (payload.groupCount === null || g > payload.groupCount)) {
      setGroup(null);
    }
    render();
  });

  // 首次連線與每次重連：若記得組別就自動加入（FR-013）
  socket.on('connect', function () {
    var saved = readStoredGroup();
    if (saved === null) return;
    rejoining = true;
    render();
    joinGroup(saved, function (res) {
      rejoining = false;
      if (!res.ok) setGroup(null); // 例如伺服器重啟後尚未設定組數
      render();
    });
  });

  // ---- 選組（group-section） ----
  var groupSection = document.getElementById('group-section');
  var groupClosed = document.getElementById('group-closed');
  var groupForm = document.getElementById('group-form');
  var groupSelect = document.getElementById('group-select');
  var groupLabel = document.getElementById('group-label');
  var waitingSection = document.getElementById('waiting-section');
  var waitingTitle = document.getElementById('waiting-title');
  var phaseLabel = document.getElementById('phase-label');
  var renderedCount = null;

  groupForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var n = Number(groupSelect.value);
    joinGroup(n, function (res) {
      if (!res.ok) showError(res.error);
      render();
    });
  });

  // 組數改變時才重建選單，並保留目前的選擇（FR-024）
  function renderOptions(count) {
    if (renderedCount === count) return;
    var selected = groupSelect.value;
    groupSelect.textContent = '';
    for (var i = 1; i <= count; i += 1) {
      var option = document.createElement('option');
      option.value = String(i);
      option.textContent = '第 ' + i + ' 組';
      groupSelect.appendChild(option);
    }
    if (selected && Number(selected) <= count) groupSelect.value = selected;
    renderedCount = count;
  }

  function render() {
    var p = window.app.state.phase;
    if (!p) return;
    var g = window.app.state.group;

    phaseLabel.textContent = PHASE_LABELS[p.phase] || p.phase;
    groupLabel.hidden = g === null;
    groupLabel.textContent = g === null ? '' : '第 ' + g + ' 組';

    // 未選組：任何階段（含已結束）都只顯示選組畫面（Clarifications Q2）
    groupSection.hidden = g !== null || rejoining;
    if (p.groupCount === null) {
      groupClosed.hidden = false;
      groupForm.hidden = true;
    } else {
      groupClosed.hidden = true;
      groupForm.hidden = false;
      renderOptions(p.groupCount);
    }

    // 已選組且尚未開始：等待畫面；搶答中／已結束交給 003、004 的區塊
    var waiting = g !== null && (p.phase === 'NOT_IMPORTED' || p.phase === 'READY');
    waitingSection.hidden = !waiting;
    if (waiting) waitingTitle.textContent = '第 ' + g + ' 組，等待老師開始搶答';
  }
})();
