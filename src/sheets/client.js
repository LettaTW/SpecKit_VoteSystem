'use strict';

/**
 * Google Sheets 存取（design D4）。
 *
 * - 介面：docs/interfaces.md 6.2；specs/002-guided-notes-import/contracts/sheets-client.md。
 * - googleapis 在實際呼叫時才載入；建立 client 不讀金鑰、不連線。
 * - 不 reject；失敗回傳 { ok:false, error:{ code, message } }。
 * - Google API 的原始錯誤可能含金鑰路徑，一律不回傳、不寫 log（research R3、R4）。
 * - 004 之後在本檔加入 exportAnswers。
 */

const fs = require('node:fs/promises');
const { quoteSheetTitle, parseSheetUrl, locateQuestions } = require('./locator');

const SCOPES = Object.freeze(['https://www.googleapis.com/auth/spreadsheets']);
const DEFAULT_TIMEOUT_MS = 30000;

/** 錯誤訊息（data-model.md 第 4 節） */
const MESSAGES = Object.freeze({
  SPREADSHEET_NOT_FOUND: '找不到這份試算表。請確認網址是否完整、檔案是否仍存在。',
  TAB_NOT_FOUND: '找不到網址指定的分頁。請切到要匯入的分頁後重新複製網址。',
  SHEET_PERMISSION: '沒有讀取權限。請把試算表共用給服務帳號的電子郵件，並確認已啟用 Google Sheets API。',
  SHEETS_AUTH: '服務帳號金鑰未設定或無效。請依 README 設定 GOOGLE_APPLICATION_CREDENTIALS 後重試。',
  SHEETS_API_ERROR:
    '讀取 Google Sheets 失敗。請確認檔案是 Google 試算表（不是上傳的 Excel 檔）、網路正常，稍後再試。',
  TIMEOUT: '讀取超過 30 秒沒有回應。請檢查網路後重試。',
});

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

/** 金鑰檔可讀，且是含 client_email 與 private_key 的 JSON */
async function hasUsableCredentials() {
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!path) return false;
  try {
    const key = JSON.parse(await fs.readFile(path, 'utf8'));
    return Boolean(key && typeof key.client_email === 'string' && key.client_email
      && typeof key.private_key === 'string' && key.private_key);
  } catch {
    return false;
  }
}

/**
 * 使用環境變數 GOOGLE_APPLICATION_CREDENTIALS 指定的金鑰建立 Sheets API 物件。
 * 只載入 Sheets：完整的 googleapis 會載入全部 API，在網路磁碟上要數十秒。
 */
function createGoogleApi() {
  const { sheets, auth } = require('googleapis/build/src/apis/sheets');
  return sheets({ version: 'v4', auth: new auth.GoogleAuth({ scopes: [...SCOPES] }) });
}

/** 例外 → 錯誤代碼（research R4，依序判斷） */
function toError(err) {
  const code = String(err?.code ?? '');
  const status = err?.response?.status ?? err?.status;
  if (code === 'TimeoutError' || err?.name === 'AbortError') {
    return fail('SHEETS_API_ERROR', MESSAGES.TIMEOUT);
  }
  if (err?.response?.data?.error === 'invalid_grant' || code.startsWith('ERR_OSSL') || status === 401) {
    return fail('SHEETS_AUTH', MESSAGES.SHEETS_AUTH);
  }
  if (status === 403) return fail('SHEET_PERMISSION', MESSAGES.SHEET_PERMISSION);
  if (status === 404) return fail('SHEET_NOT_FOUND', MESSAGES.SPREADSHEET_NOT_FOUND);
  return fail('SHEETS_API_ERROR', MESSAGES.SHEETS_API_ERROR);
}

/** 分頁屬性清單；回應格式不符時回傳 null */
function tabsOf(data) {
  const sheets = data?.sheets;
  if (!Array.isArray(sheets) || sheets.length === 0) return null;
  if (!sheets.every((s) => typeof s?.properties?.title === 'string')) return null;
  // API 省略值為 0 的欄位時，sheetId 視為 0
  return sheets.map((s) => ({ sheetId: s.properties.sheetId ?? 0, sheetTitle: s.properties.title }));
}

/**
 * @param {{ api?: object, timeoutMs?: number }} [options]
 *   api：測試用的假 Sheets API 物件；提供時不檢查金鑰、不認證。
 *   timeoutMs：認證加讀取的總時限。
 */
function createSheetsClient({ api, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  /** 在總時限內執行 work(signal)；逾時就中止請求並回傳失敗，之後的結果不會被使用 */
  async function withTimeLimit(work) {
    const controller = new AbortController();
    let timer;
    const timedOut = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(fail('SHEETS_API_ERROR', MESSAGES.TIMEOUT));
      }, timeoutMs);
    });
    try {
      return await Promise.race([work(controller.signal).catch(toError), timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function read(sheetsApi, spreadsheetId, gid, signal) {
    signal.throwIfAborted();
    const meta = await sheetsApi.spreadsheets.get(
      { spreadsheetId, fields: 'sheets(properties(sheetId,title),merges)' },
      { signal },
    );
    const tabs = tabsOf(meta.data);
    if (!tabs) return fail('SHEETS_API_ERROR', MESSAGES.SHEETS_API_ERROR);
    const tab = gid === null ? tabs[0] : tabs.find((t) => t.sheetId === gid);
    if (!tab) return fail('SHEET_NOT_FOUND', MESSAGES.TAB_NOT_FOUND);

    signal.throwIfAborted();
    const values = await sheetsApi.spreadsheets.values.get(
      { spreadsheetId, range: quoteSheetTitle(tab.sheetTitle), valueRenderOption: 'FORMATTED_VALUE' },
      { signal },
    );
    const located = locateQuestions(values.data.values || []);
    if (!located.ok) return located;

    return {
      ok: true,
      data: {
        sheet: { spreadsheetId, sheetId: tab.sheetId, sheetTitle: tab.sheetTitle },
        questions: located.data.questions,
      },
    };
  }

  /** 讀取 Guided Notes：解析網址 → 找分頁 → 讀顯示值 → 定位題目 */
  async function importSheet(url) {
    const parsed = parseSheetUrl(url);
    if (!parsed.ok) return parsed;
    const { spreadsheetId, gid } = parsed.data;
    if (!api && !(await hasUsableCredentials())) return fail('SHEETS_AUTH', MESSAGES.SHEETS_AUTH);

    // 載入套件是同步的本機工作，不計入讀取時限；每次重新建立，金鑰檔修好後不必重啟
    let sheetsApi;
    try {
      sheetsApi = api || createGoogleApi();
    } catch (err) {
      return toError(err);
    }
    return withTimeLimit((signal) => read(sheetsApi, spreadsheetId, gid, signal));
  }

  return { importSheet };
}

module.exports = { createSheetsClient };
