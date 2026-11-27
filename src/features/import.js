'use strict';

/**
 * 002：匯入 Guided Notes 的 REST 接線（POST /api/import）。
 *
 * - 介面：docs/interfaces.md 第 3、8 節；specs/002-guided-notes-import/contracts/rest-import.md。
 * - 只實作 registerRoutes；題號清單由 001 的 phase 推送。
 * - log 只記題數或錯誤代碼，不記網址、試算表資訊與原始錯誤（research R8）。
 * - 同時匯入不加鎖，以最後讀取完成且成功的那次為準。
 */

const { ok, fail } = require('../activity');
const { createSheetsClient } = require('../sheets/client');

const PATH = '/api/import';

const MESSAGES = Object.freeze({
  INVALID_INPUT: '請輸入 Google Sheets 網址後再匯入。',
  INTERNAL_ERROR: '系統發生錯誤，請稍後再試。',
});

/** 錯誤代碼 → HTTP 狀態（interfaces 第 3 節）；未列出的代碼視為 500 */
const STATUS = Object.freeze({
  INVALID_INPUT: 400,
  INVALID_URL: 400,
  HEADER_NOT_FOUND: 400,
  NO_QUESTIONS: 400,
  DUPLICATE_QUESTION: 400,
  INVALID_PHASE: 409,
  SHEET_NOT_FOUND: 502,
  SHEET_PERMISSION: 502,
  SHEETS_AUTH: 502,
  SHEETS_API_ERROR: 502,
  INTERNAL_ERROR: 500,
});

function sendFailure(res, result) {
  console.log(`[import] 失敗：${result.error.code}`);
  res.status(STATUS[result.error.code] || 500).json(result);
}

function createImportModule({ sheets = createSheetsClient() } = {}) {
  function registerRoutes(app, ctx) {
    app.post(PATH, async (req, res) => {
      try {
        const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
        if (!url) return sendFailure(res, fail('INVALID_INPUT', MESSAGES.INVALID_INPUT));

        // 搶答開始後直接拒絕，不讀取 Google
        const allowed = ctx.activity.checkCanImport();
        if (!allowed.ok) return sendFailure(res, allowed);

        const result = await sheets.importSheet(url);
        if (!result.ok) return sendFailure(res, result);

        // importSheet 會再檢查一次階段（讀取途中可能已開始搶答）；中間不得再 await
        const applied = ctx.activity.importSheet(result.data);
        if (!applied.ok) return sendFailure(res, applied);

        const { questionNumbers } = applied.data;
        console.log(`[import] 成功：${questionNumbers.length} 題`);
        res.json(ok({ questionNumbers }));
        ctx.publishAll();
      } catch (err) {
        console.error(`[import] 非預期錯誤：${err && err.name}`);
        if (!res.headersSent) sendFailure(res, fail('INTERNAL_ERROR', MESSAGES.INTERNAL_ERROR));
      }
      return undefined;
    });

    // express.json() 在 server.js，它的解析錯誤只能由後面的錯誤處理器接手（research R7）
    app.use(PATH, (err, req, res, next) => {
      if (res.headersSent) return next(err);
      const isClientError = err.status >= 400 && err.status < 500;
      const code = isClientError ? 'INVALID_INPUT' : 'INTERNAL_ERROR';
      return sendFailure(res, fail(code, MESSAGES[code]));
    });
  }

  return { registerRoutes };
}

module.exports = createImportModule();
module.exports.createImportModule = createImportModule;
