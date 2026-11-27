'use strict';

/**
 * 004：結果推送與匯出的伺服器端接線。
 *
 * - 介面：docs/interfaces.md 3、5.1、7.2、8；specs/004-results-export/contracts/server.md。
 * - results 只在 ENDED 送出，送給所有連線（design D5）；未選組學生由前端不顯示。
 * - 匯出不修改 Activity、不推送；失敗可直接重試。
 * - log 只記題數或錯誤代碼（research R9）。
 */

const { ok, fail } = require('../activity');
const { createSheetsClient } = require('../sheets/client');

const PATH = '/api/export';

const MESSAGES = Object.freeze({
  INVALID_PHASE: '搶答尚未結束，結束後才能匯出。',
  INVALID_INPUT: '匯出請求格式不正確，請重新整理頁面後再試。',
  INTERNAL_ERROR: '系統發生錯誤，請稍後再試。',
});

/** 錯誤代碼 → HTTP 狀態（interfaces 第 3 節）；未列出的代碼視為 500 */
const STATUS = Object.freeze({
  INVALID_INPUT: 400,
  INVALID_PHASE: 409,
  SHEET_NOT_FOUND: 502,
  SHEET_PERMISSION: 502,
  SHEETS_AUTH: 502,
  SHEETS_API_ERROR: 502,
  INTERNAL_ERROR: 500,
});

function sendFailure(res, result) {
  console.log(`[export] 失敗：${result.error.code}`);
  res.status(STATUS[result.error.code] || 500).json(result);
}

/**
 * 在寫入內容前註記勝出組別，例如「第 2 組：CPU」。
 * getExportData() 的 cells 與 getResults() 中有勝者的題目同樣依題目順序
 * （specs/003-buzz-answering/data-model.md）；對不上時 throw，不寫入任何內容。
 */
function labelWithGroup(cells, results) {
  const winners = results.filter((r) => r.winner !== null).map((r) => r.winner);
  const aligned = winners.length === cells.length && cells.every((c, i) => c.answer === winners[i].answer);
  if (!aligned) throw new Error('結果與匯出資料不一致');
  return cells.map((c, i) => ({ answerCell: c.answerCell, answer: `第 ${winners[i].group} 組：${c.answer}` }));
}

function createExportModule({ sheets = createSheetsClient() } = {}) {
  function registerRoutes(app, ctx) {
    app.post(PATH, async (req, res) => {
      try {
        // getExportData() 只在 ENDED 回傳資料
        const exportData = ctx.activity.getExportData();
        if (exportData === null) return sendFailure(res, fail('INVALID_PHASE', MESSAGES.INVALID_PHASE));

        const cells = labelWithGroup(exportData.cells, ctx.activity.getResults());
        const result = await sheets.exportAnswers(exportData.sheet, cells);
        if (!result.ok) return sendFailure(res, result);

        const { writtenCount } = result.data;
        console.log(`[export] 成功：${writtenCount} 題`);
        res.json(ok({ writtenCount }));
      } catch (err) {
        console.error(`[export] 非預期錯誤：${err && err.name}`);
        if (!res.headersSent) sendFailure(res, fail('INTERNAL_ERROR', MESSAGES.INTERNAL_ERROR));
      }
      return undefined;
    });

    // express.json() 在 server.js，它的解析錯誤只能由後面的錯誤處理器接手
    app.use(PATH, (err, req, res, next) => {
      if (res.headersSent) return next(err);
      const isClientError = err.status >= 400 && err.status < 500;
      const code = isClientError ? 'INVALID_INPUT' : 'INTERNAL_ERROR';
      return sendFailure(res, fail(code, MESSAGES[code]));
    });
  }

  /** getResults() 只在 ENDED 回傳資料 */
  function emitState(socket, audience, ctx) {
    const results = ctx.activity.getResults();
    if (results !== null) socket.emit('results', { results });
  }

  return { registerRoutes, emitState };
}

module.exports = createExportModule();
module.exports.createExportModule = createExportModule;
