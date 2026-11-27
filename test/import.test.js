'use strict';

// 002：Sheets client 與 POST /api/import。全部使用假 API，不連線 Google。

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

// ---------------------------------------------------------------------------
// 測試工具（T003）
// ---------------------------------------------------------------------------
/** 單題範本版面：標題在索引列 3，題號欄 1、作答欄 6，題號 1–6 在索引列 4、6…14 */
function templateGrid() {
  const grid = [['Guided Notes'], [], [], ['', '題號', '題目', '', '', '', '作答']];
  for (let n = 1; n <= 6; n += 1) {
    grid.push(['', String(n), `第 ${n} 題敘述`]);
    if (n < 6) grid.push([]);
  }
  return grid;
}

/**
 * 假 Sheets API：記錄每次參數。
 * getError / valuesError：該呼叫要拋出的錯誤；hang：'get' | 'values' 表示該呼叫永不回應。
 */
function fakeApi({
  sheets = [{ properties: { sheetId: 0, title: '工作表1' } }],
  values = templateGrid(),
  getError,
  valuesError,
  hang,
} = {}) {
  const calls = [];
  const forever = () => new Promise(() => {});
  const forbidden = (name) => () => {
    throw new Error(`匯入不得呼叫 ${name}`);
  };
  return {
    calls,
    spreadsheets: {
      batchUpdate: forbidden('spreadsheets.batchUpdate'),
      async get(params, options) {
        calls.push({ method: 'get', params, options });
        if (hang === 'get') return forever();
        if (getError) throw getError;
        return { data: { sheets } };
      },
      values: {
        update: forbidden('values.update'),
        batchUpdate: forbidden('values.batchUpdate'),
        append: forbidden('values.append'),
        clear: forbidden('values.clear'),
        async get(params, options) {
          calls.push({ method: 'values.get', params, options });
          if (hang === 'values') return forever();
          if (valuesError) throw valuesError;
          return { data: values === null ? {} : { values } };
        },
      },
    },
  };
}

/** 假 sheets client 回傳的 ImportData */
function importData(numbers = [1, 2, 3]) {
  return {
    ok: true,
    data: {
      sheet: { spreadsheetId: 'sheet-abc', sheetId: 0, sheetTitle: '工作表1' },
      questions: numbers.map((number, i) => ({ number, answerCell: { row: 4 + i, col: 6 } })),
    },
  };
}

/** 假 sheets client：impl(url) 決定回應；calls 記錄收到的網址 */
function fakeSheets(impl = async () => importData()) {
  const calls = [];
  return {
    calls,
    importSheet(url) {
      calls.push(url);
      return impl(url);
    },
  };
}

/** 在隨機 port 啟動真正的伺服器（roles + import），測試結束後關閉 */
async function startServer(t, sheets) {
  // 延後載入，讓 client 測試不受路由模組影響
  const { createServer } = require('../src/server');
  const roles = require('../src/features/roles');
  const { createImportModule } = require('../src/features/import');

  const server = createServer({ modules: [roles, createImportModule({ sheets })] });
  // 靜音階段與匯入 log
  t.mock.method(console, 'log', () => {});

  const published = [];
  const publishAll = server.ctx.publishAll;
  server.ctx.publishAll = () => {
    published.push(server.activity.getPhaseSnapshot());
    publishAll();
  };

  await new Promise((resolve) => server.httpServer.listen(0, resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.httpServer.closeAllConnections();
        server.io.close(() => resolve());
      }),
  );
  const { port } = server.httpServer.address();

  /**
   * POST /api/import；body 為字串時原樣送出。
   * 不用 fetch：listen(0) 偶爾分到 fetch 拒絕的連接埠（bad port），使測試不穩定。
   */
  function post(body, { contentType = 'application/json' } = {}) {
    const http = require('node:http');
    const payload = typeof body === 'string' || body === undefined ? body : JSON.stringify(body);
    const headers = contentType ? { 'Content-Type': contentType } : {};
    return new Promise((resolve, reject) => {
      const request = http.request(
        { host: '127.0.0.1', port, path: '/api/import', method: 'POST', headers },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            text += chunk;
          });
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode, body: JSON.parse(text) });
            } catch (err) {
              reject(err);
            }
          });
        },
      );
      request.on('error', reject);
      request.end(payload);
    });
  }

  return { ...server, post, published };
}

const URL_OK = 'https://docs.google.com/spreadsheets/d/sheet-abc/edit';

// ---------------------------------------------------------------------------
// US1：client 正常與邊界（T006）
// ---------------------------------------------------------------------------
describe('US1 client importSheet', () => {
  const { createSheetsClient } = require('../src/sheets/client');
  const twoSheets = [
    { properties: { sheetId: 0, title: '第一頁' } },
    { properties: { sheetId: 77, title: 'Guided Notes' } },
  ];

  test('沒有 gid 時讀第一個分頁並回傳 ImportData', async () => {
    const api = fakeApi({ sheets: twoSheets });
    const res = await createSheetsClient({ api }).importSheet(URL_OK);
    assert.equal(res.ok, true);
    assert.deepEqual(res.data.sheet, { spreadsheetId: 'sheet-abc', sheetId: 0, sheetTitle: '第一頁' });
    assert.deepEqual(
      res.data.questions,
      [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, answerCell: { row: 2 + n * 2, col: 6 } })),
    );
    assert.equal(api.calls[1].params.range, "'第一頁'");
  });

  test('指定 gid 時讀該分頁，range 為加引號名稱', async () => {
    const api = fakeApi({ sheets: twoSheets });
    const res = await createSheetsClient({ api }).importSheet(`${URL_OK}#gid=77`);
    assert.equal(res.data.sheet.sheetId, 77);
    assert.equal(api.calls[1].params.range, "'Guided Notes'");
  });

  test('gid=0 不是第一個分頁時仍讀到 sheetId 0（含 API 省略 sheetId 的情況）', async () => {
    const api = fakeApi({ sheets: [twoSheets[1], { properties: { title: '原始頁' } }] });
    const res = await createSheetsClient({ api }).importSheet(`${URL_OK}#gid=0`);
    assert.deepEqual(res.data.sheet, { spreadsheetId: 'sheet-abc', sheetId: 0, sheetTitle: '原始頁' });
  });

  test("名稱含 ' 時 range 寫成 ''", async () => {
    const api = fakeApi({ sheets: [{ properties: { sheetId: 0, title: "Tom's" } }] });
    await createSheetsClient({ api }).importSheet(URL_OK);
    assert.equal(api.calls[1].params.range, "'Tom''s'");
  });

  test('只呼叫兩個讀取方法並帶正確參數', async () => {
    const api = fakeApi();
    await createSheetsClient({ api }).importSheet(URL_OK);
    assert.deepEqual(api.calls.map((c) => c.method), ['get', 'values.get']);
    assert.deepEqual(api.calls[0].params, {
      spreadsheetId: 'sheet-abc',
      fields: 'sheets(properties(sheetId,title),merges)',
    });
    assert.equal(api.calls[1].params.spreadsheetId, 'sheet-abc');
    assert.equal(api.calls[1].params.valueRenderOption, 'FORMATTED_VALUE');
  });

  test('values 缺省（空白工作表）→ HEADER_NOT_FOUND', async () => {
    const api = fakeApi({ values: null });
    const res = await createSheetsClient({ api }).importSheet(URL_OK);
    assert.equal(res.error.code, 'HEADER_NOT_FOUND');
  });

  test('建立 client 不需要金鑰', () => {
    assert.doesNotThrow(() => createSheetsClient());
  });
});

// ---------------------------------------------------------------------------
// US1：路由正常案例（T007）
// ---------------------------------------------------------------------------
describe('US1 POST /api/import', () => {
  test('成功回 200 與題號，進入 READY 並推送一次', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);

    const res = await server.post({ url: `  ${URL_OK}  ` });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, data: { questionNumbers: [1, 2, 3] } });
    assert.deepEqual(sheets.calls, [URL_OK]);
    assert.deepEqual(server.published, [{ phase: 'READY', groupCount: null, questionNumbers: [1, 2, 3] }]);
  });

  test('回應與推送快照不含試算表資訊與填空格位置', async (t) => {
    const server = await startServer(t, fakeSheets());
    const res = await server.post({ url: URL_OK });
    const text = JSON.stringify([res.body, server.published]);
    for (const secret of ['sheet-abc', 'answerCell', 'spreadsheetId', '工作表1']) {
      assert.equal(text.includes(secret), false, secret);
    }
  });
});

// ---------------------------------------------------------------------------
// US2：client 錯誤（T015）
// ---------------------------------------------------------------------------
describe('US2 client 失敗', () => {
  const { createSheetsClient } = require('../src/sheets/client');
  const SECRET = 'FAKE-SECRET-/home/someone/key.json';

  const httpError = (status, data) =>
    Object.assign(new Error(SECRET), { code: status, status, response: { status, data } });

  /** 執行匯入，並確認失敗訊息不含敏感字串 */
  async function failureOf(options, url = URL_OK) {
    const res = await createSheetsClient(options).importSheet(url);
    assert.equal(res.ok, false);
    assert.equal(res.error.message.includes('SECRET'), false);
    return res.error;
  }

  test('網址錯誤時不呼叫 API', async () => {
    const api = fakeApi();
    assert.equal((await failureOf({ api }, 'https://example.com')).code, 'INVALID_URL');
    assert.equal(api.calls.length, 0);
  });

  test('指定的分頁不存在 → SHEET_NOT_FOUND（分頁訊息）', async () => {
    const api = fakeApi();
    const error = await failureOf({ api }, `${URL_OK}#gid=999`);
    assert.equal(error.code, 'SHEET_NOT_FOUND');
    assert.match(error.message, /分頁/);
    assert.equal(api.calls.length, 1);
  });

  test('回傳缺少分頁清單 → SHEETS_API_ERROR', async () => {
    for (const sheets of [null, [], [{}], [{ properties: { sheetId: 0 } }]]) {
      assert.equal((await failureOf({ api: fakeApi({ sheets }) })).code, 'SHEETS_API_ERROR');
    }
  });

  const classified = [
    ['400', httpError(400), 'SHEETS_API_ERROR'],
    ['401', httpError(401), 'SHEETS_AUTH'],
    ['403', httpError(403), 'SHEET_PERMISSION'],
    ['404', httpError(404), 'SHEET_NOT_FOUND'],
    ['429', httpError(429), 'SHEETS_API_ERROR'],
    ['500', httpError(500), 'SHEETS_API_ERROR'],
    ['網路錯誤', Object.assign(new Error(SECRET), { code: 'ENOTFOUND' }), 'SHEETS_API_ERROR'],
    ['invalid_grant', httpError(400, { error: 'invalid_grant' }), 'SHEETS_AUTH'],
    ['私鑰無效', Object.assign(new Error(SECRET), { code: 'ERR_OSSL_UNSUPPORTED' }), 'SHEETS_AUTH'],
  ];
  for (const [name, thrown, code] of classified) {
    for (const where of ['getError', 'valuesError']) {
      test(`${name}（${where}）→ ${code}`, async () => {
        assert.equal((await failureOf({ api: fakeApi({ [where]: thrown }) })).code, code);
      });
    }
  }

  test('拋出的不是 Error 物件 → SHEETS_API_ERROR', async () => {
    const api = fakeApi();
    api.spreadsheets.get = () => Promise.reject(null);
    assert.equal((await failureOf({ api })).code, 'SHEETS_API_ERROR');
  });

  for (const hang of ['get', 'values']) {
    test(`${hang} 不回應時逾時，並中止請求`, async () => {
      const api = fakeApi({ hang });
      const error = await failureOf({ api, timeoutMs: 30 });
      assert.equal(error.code, 'SHEETS_API_ERROR');
      assert.match(error.message, /超過 30 秒/);
      assert.equal(api.calls.at(-1).options.signal.aborted, true);
    });
  }

  test('套件自己的逾時錯誤也顯示逾時訊息', async () => {
    const api = fakeApi({ getError: Object.assign(new Error('x'), { code: 'TimeoutError' }) });
    assert.match((await failureOf({ api })).message, /超過 30 秒/);
  });

  test('逾時後才完成的讀取不影響結果，也不再發出下一個請求', async () => {
    const api = fakeApi();
    let release;
    const original = api.spreadsheets.get;
    api.spreadsheets.get = (params, options) =>
      new Promise((resolve) => {
        release = () => resolve(original(params, options));
      });
    const res = await createSheetsClient({ api, timeoutMs: 30 }).importSheet(URL_OK);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(res.ok, false);
    assert.deepEqual(api.calls.map((c) => c.method), ['get']);
  });
});

describe('US2 client 金鑰檢查', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { createSheetsClient } = require('../src/sheets/client');
  const ENV = 'GOOGLE_APPLICATION_CREDENTIALS';

  /** 設定環境變數指向臨時檔；測試後還原與刪除該臨時檔 */
  function useKeyFile(t, content) {
    const before = process.env[ENV];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vote-key-test-'));
    const file = path.join(dir, 'fake-key.json');
    if (content !== undefined) fs.writeFileSync(file, content);
    process.env[ENV] = file;
    t.after(() => {
      if (before === undefined) delete process.env[ENV];
      else process.env[ENV] = before;
      if (content !== undefined) fs.unlinkSync(file);
      fs.rmdirSync(dir);
    });
    return dir;
  }

  async function expectAuthError(dir) {
    const res = await createSheetsClient({ timeoutMs: 5000 }).importSheet(URL_OK);
    assert.equal(res.error.code, 'SHEETS_AUTH');
    if (dir) {
      assert.equal(res.error.message.includes(dir), false);
      assert.equal(res.error.message.includes('fake-key'), false);
    }
  }

  // 完整的 googleapis 會載入全部 API，在網路磁碟上要數十秒（手動驗收發現）
  test('只載入 Sheets API，不載入完整的 googleapis', async (t) => {
    // 假私鑰在簽章時就失敗，不會連線
    const dir = useKeyFile(t, JSON.stringify({ type: 'service_account', client_email: 'a@example.invalid', private_key: 'fake' }));
    await expectAuthError(dir);
    const loaded = Object.keys(require.cache).map((file) => file.replaceAll('\\', '/'));
    assert.equal(loaded.some((f) => f.endsWith('/googleapis/build/src/apis/sheets/index.js')), true);
    assert.equal(loaded.some((f) => f.endsWith('/googleapis/build/src/index.js')), false);
  });

  test('環境變數未設定', async (t) => {
    useKeyFile(t);
    delete process.env[ENV];
    await expectAuthError();
  });

  for (const [name, content] of [
    ['檔案不存在', undefined],
    ['不是 JSON', 'not json'],
    ['JSON 不是物件', 'null'],
    ['缺 private_key', JSON.stringify({ client_email: 'a@example.invalid' })],
    ['缺 client_email', JSON.stringify({ private_key: 'fake' })],
  ]) {
    test(name, async (t) => {
      await expectAuthError(useKeyFile(t, content));
    });
  }
});

// ---------------------------------------------------------------------------
// US2：路由錯誤（T016）
// ---------------------------------------------------------------------------
describe('US2 POST /api/import 失敗', () => {
  const failWith = (code) => async () => ({ ok: false, error: { code, message: `訊息 ${code}` } });

  test('請求格式錯誤時回 400 且不呼叫 client', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    const requests = [
      [undefined, { contentType: null }],
      ['', {}],
      ['{壞 JSON', {}],
      [{}, {}],
      [{ url: 5 }, {}],
      [{ url: '   ' }, {}],
      [[URL_OK], {}],
      [`url=${URL_OK}`, { contentType: 'text/plain' }],
    ];
    for (const [body, options] of requests) {
      const res = await server.post(body, options);
      assert.equal(res.status, 400, String(body));
      assert.equal(res.body.error.code, 'INVALID_INPUT');
    }
    assert.equal(sheets.calls.length, 0);
    assert.equal(server.published.length, 0);
  });

  for (const [code, status] of [
    ['INVALID_URL', 400],
    ['HEADER_NOT_FOUND', 400],
    ['NO_QUESTIONS', 400],
    ['DUPLICATE_QUESTION', 400],
    ['INVALID_INPUT', 400],
    ['SHEET_NOT_FOUND', 502],
    ['SHEET_PERMISSION', 502],
    ['SHEETS_AUTH', 502],
    ['SHEETS_API_ERROR', 502],
  ]) {
    test(`${code} → ${status}，狀態不變`, async (t) => {
      const server = await startServer(t, fakeSheets(failWith(code)));
      const res = await server.post({ url: URL_OK });
      assert.equal(res.status, status);
      assert.deepEqual(res.body, { ok: false, error: { code, message: `訊息 ${code}` } });
      assert.equal(server.activity.phase, 'NOT_IMPORTED');
      assert.equal(server.published.length, 0);
    });
  }

  test('READY 時重新匯入失敗，原題目與組數保留', async (t) => {
    const server = await startServer(t, fakeSheets(failWith('HEADER_NOT_FOUND')));
    server.activity.setGroupCount(4);
    server.activity.importSheet(importData([8, 9]).data);
    const before = server.activity.getPhaseSnapshot();
    await server.post({ url: URL_OK });
    assert.deepEqual(server.activity.getPhaseSnapshot(), before);
  });

  test('client 拋出例外 → 500 INTERNAL_ERROR，不外洩內容', async (t) => {
    const errors = t.mock.method(console, 'error', () => {});
    const server = await startServer(
      t,
      fakeSheets(async () => {
        throw new Error('FAKE-SECRET');
      }),
    );
    const res = await server.post({ url: URL_OK });
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, 'INTERNAL_ERROR');
    const logged = JSON.stringify([res.body, errors.mock.calls.map((c) => c.arguments)]);
    assert.equal(logged.includes('FAKE-SECRET'), false);
  });

  test('失敗 log 只有錯誤代碼', async (t) => {
    const server = await startServer(t, fakeSheets(failWith('SHEET_PERMISSION')));
    await server.post({ url: URL_OK });
    const lines = console.log.mock.calls.map((c) => c.arguments.join(' '));
    assert.deepEqual(lines.filter((l) => l.startsWith('[import]')), ['[import] 失敗：SHEET_PERMISSION']);
  });
});

// ---------------------------------------------------------------------------
// US3：重新匯入與階段限制（T021）
// ---------------------------------------------------------------------------
describe('US3 POST /api/import 階段與同時匯入', () => {
  /** 讓測試控制每次匯入何時完成；waitFor(n) 等到收到第 n 個呼叫 */
  function controlledSheets() {
    const pending = [];
    let notify = () => {};
    const sheets = fakeSheets(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
          notify();
        }),
    );
    sheets.pending = pending;
    sheets.waitFor = (n) =>
      new Promise((resolve) => {
        notify = () => {
          if (pending.length >= n) resolve();
        };
        notify();
      });
    return sheets;
  }

  test('READY 重新匯入取代題目並保留組數', async (t) => {
    const server = await startServer(t, fakeSheets(async () => importData([7, 8])));
    server.activity.setGroupCount(5);
    server.activity.importSheet(importData([1, 2, 3]).data);

    const res = await server.post({ url: URL_OK });

    assert.equal(res.status, 200);
    assert.deepEqual(server.activity.getPhaseSnapshot(), { phase: 'READY', groupCount: 5, questionNumbers: [7, 8] });
    assert.equal(server.published.length, 1);
  });

  for (const phase of ['ANSWERING', 'ENDED']) {
    test(`${phase} 回 409，且不讀取 Google`, async (t) => {
      const sheets = fakeSheets();
      const server = await startServer(t, sheets);
      server.activity.setGroupCount(2);
      server.activity.importSheet(importData([1]).data);
      server.activity.start();
      if (phase === 'ENDED') server.activity.end();
      const before = server.activity.getPhaseSnapshot();

      const res = await server.post({ url: URL_OK });

      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'INVALID_PHASE');
      assert.match(res.body.error.message, /不能再匯入/);
      assert.equal(sheets.calls.length, 0);
      assert.deepEqual(server.activity.getPhaseSnapshot(), before);
      assert.equal(server.published.length, 0);
    });
  }

  test('讀取途中老師開始搶答 → 409，題目不變', async (t) => {
    const sheets = controlledSheets();
    const server = await startServer(t, sheets);
    server.activity.setGroupCount(2);
    server.activity.importSheet(importData([1]).data);

    const response = server.post({ url: URL_OK });
    await sheets.waitFor(1);
    server.activity.start();
    sheets.pending[0](importData([50]));

    const res = await response;
    assert.equal(res.status, 409);
    assert.deepEqual(server.activity.getPhaseSnapshot().questionNumbers, [1]);
    assert.equal(server.published.length, 0);
  });

  test('兩次匯入以最後讀取完成者為準', async (t) => {
    const sheets = controlledSheets();
    const server = await startServer(t, sheets);

    const first = server.post({ url: `${URL_OK}#gid=1` });
    await sheets.waitFor(1);
    const second = server.post({ url: `${URL_OK}#gid=2` });
    await sheets.waitFor(2);

    sheets.pending[1](importData([20])); // 後送出的先完成
    assert.equal((await second).status, 200);
    sheets.pending[0](importData([10]));
    assert.equal((await first).status, 200);

    assert.deepEqual(server.activity.getPhaseSnapshot().questionNumbers, [10]);
    assert.deepEqual(server.published.map((p) => p.questionNumbers), [[20], [10]]);
  });

  test('一次成功後另一次失敗，成功結果保留', async (t) => {
    const sheets = controlledSheets();
    const server = await startServer(t, sheets);

    const first = server.post({ url: URL_OK });
    await sheets.waitFor(1);
    const second = server.post({ url: URL_OK });
    await sheets.waitFor(2);

    sheets.pending[0](importData([30]));
    await first;
    sheets.pending[1]({ ok: false, error: { code: 'SHEETS_API_ERROR', message: '失敗' } });
    assert.equal((await second).status, 502);

    assert.deepEqual(server.activity.getPhaseSnapshot().questionNumbers, [30]);
  });
});
