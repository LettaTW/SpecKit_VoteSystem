'use strict';

// 004：結果推送、座標換算、exportAnswers 與 POST /api/export。全部使用假 API，不連線 Google。

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { Activity } = require('../src/activity');

// ---------------------------------------------------------------------------
// 測試工具（T002）
// ---------------------------------------------------------------------------
const SHEET = Object.freeze({ spreadsheetId: 'sheet-abc', sheetId: 0, sheetTitle: '匯入時名稱' });

/** 三題，填空格在 G5、G7、G9（0-based：列 4、6、8，欄 6） */
const QUESTIONS = Object.freeze([1, 2, 3].map((number) => ({ number, answerCell: { row: 2 + number * 2, col: 6 } })));

/**
 * 把活動推進到指定階段。搶答中起已有作答：
 * 第 1 題第 2 組先答（第 1 組後到）、第 2 題第 1 組、第 3 題無人作答。
 */
function advance(activity, phase = 'ENDED', { submit = true } = {}) {
  if (phase === 'NOT_IMPORTED') return activity;
  activity.setGroupCount(3);
  activity.importSheet({ sheet: { ...SHEET }, questions: QUESTIONS });
  if (phase === 'READY') return activity;
  activity.start();
  if (submit) {
    activity.submit({ group: 2, questionNumber: 1, answer: 'CPU' });
    activity.submit({ group: 1, questionNumber: 1, answer: '後到答案' });
    activity.submit({ group: 1, questionNumber: 2, answer: '=1+1' });
  }
  if (phase === 'ANSWERING') return activity;
  activity.end();
  return activity;
}

/** 範本式合併：第 5、7、9 列的 G:H */
const TEMPLATE_MERGES = [4, 6, 8].map((row) => ({
  startRowIndex: row,
  endRowIndex: row + 1,
  startColumnIndex: 6,
  endColumnIndex: 8,
}));

/**
 * 假 Sheets API：記錄每次參數。
 * getError / writeError：該呼叫要拋出的錯誤；hang：'get' | 'write' 表示該呼叫永不回應。
 */
function fakeApi({
  sheets = [{ properties: { sheetId: 0, title: '目前名稱' }, merges: TEMPLATE_MERGES }],
  getError,
  writeError,
  hang,
} = {}) {
  const calls = [];
  const forever = () => new Promise(() => {});
  const forbidden = (name) => () => {
    throw new Error(`匯出不得呼叫 ${name}`);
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
        append: forbidden('values.append'),
        clear: forbidden('values.clear'),
        async batchUpdate(params, options) {
          calls.push({ method: 'write', params, options });
          if (hang === 'write') return forever();
          if (writeError) throw writeError;
          return { data: {} };
        },
      },
    },
  };
}

/** 假 sheets client：impl 決定回應；calls 記錄收到的參數 */
function fakeSheets(impl = async (sheet, cells) => ({ ok: true, data: { writtenCount: cells.length } })) {
  const calls = [];
  return {
    calls,
    exportAnswers(sheet, cells) {
      calls.push({ sheet, cells });
      return impl(sheet, cells);
    },
  };
}

/** 只記錄 emit 的假連線 */
function fakeSocket(id) {
  return {
    id,
    data: {},
    emitted: [],
    on() {},
    join() {},
    leave() {},
    emit(event, payload) {
      this.emitted.push([event, payload]);
    },
  };
}

/** 在隨機 port 啟動真正的伺服器（roles + export），測試結束後關閉 */
async function startServer(t, sheets) {
  const { createServer } = require('../src/server');
  const roles = require('../src/features/roles');
  const { createExportModule } = require('../src/features/export');

  const server = createServer({ modules: [roles, createExportModule({ sheets })] });
  t.mock.method(console, 'log', () => {});

  await new Promise((resolve) => server.httpServer.listen(0, resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.httpServer.closeAllConnections();
        server.io.close(() => resolve());
      }),
  );
  const { port } = server.httpServer.address();

  // 不用 fetch：listen(0) 偶爾分到 fetch 拒絕的連接埠（bad port），使測試不穩定
  function post(body = '{}') {
    const http = require('node:http');
    return new Promise((resolve, reject) => {
      const request = http.request(
        { host: '127.0.0.1', port, path: '/api/export', method: 'POST', headers: { 'Content-Type': 'application/json' } },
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
      request.end(body);
    });
  }

  return { ...server, post };
}

// ---------------------------------------------------------------------------
// US1：results 推送（T004）
// ---------------------------------------------------------------------------
describe('US1 results 推送', () => {
  /** 以真正的模組順序建立 hub，連上老師、學生與未選組三個假連線 */
  function setup(phase) {
    const { createHub } = require('../src/server');
    const roles = require('../src/features/roles');
    const buzz = require('../src/features/buzz');
    const { createExportModule } = require('../src/features/export');

    const activity = advance(new Activity(), phase);
    const sockets = [];
    const hub = createHub({
      activity,
      modules: [roles, buzz, createExportModule({ sheets: fakeSheets() })],
      listAll: () => sockets,
      listRoom: () => [],
    });
    const join = (id, data) => {
      const socket = fakeSocket(id);
      hub.connect(socket);
      Object.assign(socket.data, data);
      sockets.push(socket);
      return socket;
    };
    const teacher = join('t', { role: 'teacher' });
    const student = join('s', { role: 'student', group: 1 });
    const guest = join('g', {});
    for (const s of sockets) s.emitted.length = 0;
    return { activity, hub, sockets, join, teacher, student, guest };
  }

  const resultsOf = (socket) => socket.emitted.filter(([event]) => event === 'results').map(([, p]) => p);

  const EXPECTED = {
    results: [
      { number: 1, winner: { group: 2, answer: 'CPU' } },
      { number: 2, winner: { group: 1, answer: '=1+1' } },
      { number: 3, winner: null },
    ],
  };

  test('ENDED 時所有連線收到相同結果，且在 phase 之後', () => {
    const { hub, sockets } = setup('ENDED');
    hub.ctx.publishAll();
    for (const socket of sockets) {
      assert.deepEqual(resultsOf(socket), [EXPECTED], socket.id);
      const events = socket.emitted.map(([event]) => event);
      assert.ok(events.indexOf('phase') < events.indexOf('results'), socket.id);
    }
  });

  test('結束當下推送結果', () => {
    const { activity, hub, student } = setup('ANSWERING');
    activity.end();
    hub.ctx.publishAll();
    assert.deepEqual(resultsOf(student), [EXPECTED]);
  });

  test('ENDED 之後的新連線立即收到結果', () => {
    const { hub } = setup('ENDED');
    const late = fakeSocket('late');
    hub.connect(late);
    assert.deepEqual(resultsOf(late), [EXPECTED]);
  });

  test('結果不含後到答案與試算表資訊', () => {
    const { hub, student } = setup('ENDED');
    hub.ctx.publishAll();
    const text = JSON.stringify(resultsOf(student));
    for (const hidden of ['後到答案', 'sheet-abc', 'answerCell']) {
      assert.equal(text.includes(hidden), false, hidden);
    }
  });

  for (const phase of ['NOT_IMPORTED', 'READY', 'ANSWERING']) {
    test(`${phase} 不傳送任何結果`, () => {
      const { hub, sockets } = setup(phase);
      hub.ctx.publishAll();
      for (const socket of sockets) assert.deepEqual(resultsOf(socket), []);
    });
  }
});

// ---------------------------------------------------------------------------
// US2：座標換算（T008）
// ---------------------------------------------------------------------------
describe('US2 toA1', () => {
  const { toA1 } = require('../src/sheets/locator');

  test('一般座標', () => {
    assert.equal(toA1('工作表1', { row: 4, col: 6 }), "'工作表1'!G5");
  });

  test('欄字母進位', () => {
    const cases = [[0, 'A'], [25, 'Z'], [26, 'AA'], [51, 'AZ'], [52, 'BA'], [701, 'ZZ'], [702, 'AAA']];
    for (const [col, letters] of cases) assert.equal(toA1('S', { row: 0, col }), `'S'!${letters}1`);
  });

  test('名稱含引號、空格、驚嘆號或像儲存格', () => {
    assert.equal(toA1("Tom's", { row: 0, col: 0 }), "'Tom''s'!A1");
    assert.equal(toA1('版面二 練習', { row: 0, col: 0 }), "'版面二 練習'!A1");
    assert.equal(toA1('A1!', { row: 1, col: 1 }), "'A1!'!B2");
  });
});

describe('US2 resolveMergeTopLeft', () => {
  const { resolveMergeTopLeft } = require('../src/sheets/locator');
  const merge = (r1, r2, c1, c2) => ({ startRowIndex: r1, endRowIndex: r2, startColumnIndex: c1, endColumnIndex: c2 });
  const merges = [merge(4, 6, 6, 8), merge(10, 11, 2, 5)];

  test('範圍內任一格回傳左上角', () => {
    for (const cell of [{ row: 4, col: 6 }, { row: 4, col: 7 }, { row: 5, col: 7 }]) {
      assert.deepEqual(resolveMergeTopLeft(cell, merges), { row: 4, col: 6 });
    }
    assert.deepEqual(resolveMergeTopLeft({ row: 10, col: 4 }, merges), { row: 10, col: 2 });
  });

  test('範圍外與緊鄰 end 邊界維持原座標', () => {
    for (const cell of [{ row: 6, col: 6 }, { row: 4, col: 8 }, { row: 3, col: 6 }, { row: 4, col: 5 }]) {
      assert.deepEqual(resolveMergeTopLeft(cell, merges), cell);
    }
  });

  test('沒有合併資訊', () => {
    assert.deepEqual(resolveMergeTopLeft({ row: 1, col: 2 }, []), { row: 1, col: 2 });
    assert.deepEqual(resolveMergeTopLeft({ row: 1, col: 2 }, undefined), { row: 1, col: 2 });
  });

  test('缺少 start 欄位視為 0', () => {
    const cell = { row: 1, col: 1 };
    assert.deepEqual(resolveMergeTopLeft(cell, [{ endRowIndex: 2, endColumnIndex: 3 }]), { row: 0, col: 0 });
  });

  test('回傳新物件且不修改輸入', () => {
    const cell = Object.freeze({ row: 9, col: 9 });
    const result = resolveMergeTopLeft(cell, merges);
    assert.notEqual(result, cell);
    assert.deepEqual(result, cell);
  });
});

// ---------------------------------------------------------------------------
// US2：exportAnswers 正常與邊界（T009）
// ---------------------------------------------------------------------------
describe('US2 client exportAnswers', () => {
  const { createSheetsClient } = require('../src/sheets/client');
  const cell = (row, answer, col = 6) => ({ answerCell: { row, col }, answer });
  const written = (api) => api.calls.find((c) => c.method === 'write').params.requestBody;

  test('合併與非合併填空格，一次寫入且用 RAW', async () => {
    const api = fakeApi();
    const res = await createSheetsClient({ api }).exportAnswers(SHEET, [cell(4, 'CPU', 7), cell(20, 'RAM', 3)]);

    assert.deepEqual(res, { ok: true, data: { writtenCount: 2 } });
    assert.deepEqual(api.calls.map((c) => c.method), ['get', 'write']);
    assert.deepEqual(api.calls[0].params, {
      spreadsheetId: 'sheet-abc',
      fields: 'sheets(properties(sheetId,title),merges)',
    });
    assert.equal(api.calls[1].params.spreadsheetId, 'sheet-abc');
    assert.deepEqual(written(api), {
      valueInputOption: 'RAW',
      data: [
        { range: "'目前名稱'!G5", values: [['CPU']] },
        { range: "'目前名稱'!D21", values: [['RAM']] },
      ],
    });
  });

  test('以 sheetId 找分頁並使用目前名稱', async () => {
    const api = fakeApi({
      sheets: [
        { properties: { sheetId: 9, title: '別頁' } },
        { properties: { sheetId: 55, title: '改名後' } },
      ],
    });
    await createSheetsClient({ api }).exportAnswers({ ...SHEET, sheetId: 55 }, [cell(4, 'a')]);
    assert.equal(written(api).data[0].range, "'改名後'!G5");
  });

  test('API 省略值為 0 的 sheetId 仍找得到', async () => {
    const api = fakeApi({ sheets: [{ properties: { title: '原始頁' } }] });
    const res = await createSheetsClient({ api }).exportAnswers(SHEET, [cell(4, 'a')]);
    assert.equal(res.ok, true);
  });

  test('重複匯出的寫入內容相同', async () => {
    const api = fakeApi();
    const client = createSheetsClient({ api });
    await client.exportAnswers(SHEET, [cell(4, 'a')]);
    await client.exportAnswers(SHEET, [cell(4, 'a')]);
    const writes = api.calls.filter((c) => c.method === 'write').map((c) => c.params);
    assert.deepEqual(writes[0], writes[1]);
  });

  test('沒有勝者時寫入 0，且完全不呼叫 API', async () => {
    const api = fakeApi();
    const res = await createSheetsClient({ api }).exportAnswers(SHEET, []);
    assert.deepEqual(res, { ok: true, data: { writtenCount: 0 } });
    assert.equal(api.calls.length, 0);
  });

  test('特殊字串原樣寫入', async () => {
    const answers = ['=1+1', '007', '1/2', '他說 "好"', '😀 emoji', '<b>x</b>'];
    const api = fakeApi({ sheets: [{ properties: { sheetId: 0, title: 'S' } }] });
    await createSheetsClient({ api }).exportAnswers(SHEET, answers.map((a, i) => cell(i, a)));
    assert.deepEqual(written(api).data.map((d) => d.values[0][0]), answers);
  });

  test('不修改傳入的資料', async () => {
    const cells = [cell(4, 'a', 7)];
    const copy = structuredClone(cells);
    await createSheetsClient({ api: fakeApi() }).exportAnswers(SHEET, cells);
    assert.deepEqual(cells, copy);
  });
});

// ---------------------------------------------------------------------------
// US2：路由正常案例（T010）
// ---------------------------------------------------------------------------
describe('US2 POST /api/export', () => {
  test('ENDED 回 200，client 只收到勝者的資料，答案前註記組別', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    advance(server.activity);
    const before = server.activity.getResults();

    const res = await server.post();

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, data: { writtenCount: 2 } });
    assert.deepEqual(sheets.calls, [
      {
        sheet: { ...SHEET },
        cells: [
          { answerCell: { row: 4, col: 6 }, answer: '第 2 組：CPU' },
          { answerCell: { row: 6, col: 6 }, answer: '第 1 組：=1+1' },
        ],
      },
    ]);
    assert.equal(server.activity.phase, 'ENDED');
    // 組別只加在寫入內容上，畫面結果與保存的作答不變
    assert.deepEqual(server.activity.getResults(), before);
    assert.equal(server.activity.getExportData().cells[0].answer, 'CPU');
  });

  test('前面的題目無人作答時，組別仍對到正確的答案', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    advance(server.activity, 'ANSWERING', { submit: false });
    server.activity.submit({ group: 3, questionNumber: 3, answer: '堆疊' });
    server.activity.submit({ group: 1, questionNumber: 2, answer: '第 9 組：假冒' });
    server.activity.end();

    await server.post();

    assert.deepEqual(
      sheets.calls[0].cells.map((c) => [c.answerCell.row, c.answer]),
      [
        [6, '第 1 組：第 9 組：假冒'],
        [8, '第 3 組：堆疊'],
      ],
    );
  });

  test('重複匯出不會重複加上組別', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    advance(server.activity);
    await server.post();
    await server.post();
    assert.deepEqual(sheets.calls[1].cells, sheets.calls[0].cells);
  });

  test('結果與匯出資料對不上時不寫入', async (t) => {
    t.mock.method(console, 'error', () => {});
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    advance(server.activity);
    server.activity.getResults = () => [{ number: 1, winner: { group: 1, answer: '不是同一個答案' } }];

    const res = await server.post();

    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, 'INTERNAL_ERROR');
    assert.equal(sheets.calls.length, 0);
  });

  test('全部無人作答回 writtenCount 0', async (t) => {
    const server = await startServer(t, fakeSheets());
    advance(server.activity, 'ENDED', { submit: false });
    assert.deepEqual((await server.post()).body, { ok: true, data: { writtenCount: 0 } });
  });

  test('回應不含試算表資訊與填空格位置', async (t) => {
    const server = await startServer(t, fakeSheets());
    advance(server.activity);
    const text = JSON.stringify((await server.post()).body);
    for (const hidden of ['sheet-abc', 'answerCell', '匯入時名稱']) assert.equal(text.includes(hidden), false);
  });
});

// ---------------------------------------------------------------------------
// US3：client 錯誤（T016）
// ---------------------------------------------------------------------------
describe('US3 client exportAnswers 失敗', () => {
  const { createSheetsClient } = require('../src/sheets/client');
  const SECRET = 'FAKE-SECRET-/home/someone/key.json';
  const CELLS = [{ answerCell: { row: 4, col: 6 }, answer: 'CPU' }];
  const httpError = (status, data) =>
    Object.assign(new Error(SECRET), { code: status, status, response: { status, data } });
  const writes = (api) => api.calls.filter((c) => c.method === 'write');

  async function failureOf(options, cells = CELLS) {
    const res = await createSheetsClient(options).exportAnswers(SHEET, cells);
    assert.equal(res.ok, false);
    assert.equal(res.error.message.includes('SECRET'), false);
    return res.error;
  }

  test('分頁已刪除 → SHEET_NOT_FOUND，不寫入', async () => {
    const api = fakeApi({ sheets: [{ properties: { sheetId: 123, title: '別頁' } }] });
    const error = await failureOf({ api });
    assert.equal(error.code, 'SHEET_NOT_FOUND');
    assert.match(error.message, /匯入時的分頁/);
    assert.equal(writes(api).length, 0);
  });

  test('分頁清單缺漏 → SHEETS_API_ERROR，不寫入', async () => {
    for (const sheets of [null, [], [{}]]) {
      const api = fakeApi({ sheets });
      const error = await failureOf({ api });
      assert.equal(error.code, 'SHEETS_API_ERROR');
      assert.match(error.message, /寫入/);
      assert.equal(writes(api).length, 0);
    }
  });

  test('兩題換算到同一個合併儲存格 → INVALID_INPUT，不寫入', async () => {
    const merges = [{ startRowIndex: 4, endRowIndex: 7, startColumnIndex: 6, endColumnIndex: 7 }];
    const api = fakeApi({ sheets: [{ properties: { sheetId: 0, title: 'S' }, merges }] });
    const error = await failureOf({ api }, [...CELLS, { answerCell: { row: 6, col: 6 }, answer: 'RAM' }]);
    assert.equal(error.code, 'INVALID_INPUT');
    assert.match(error.message, /同一個合併儲存格/);
    assert.equal(writes(api).length, 0);
  });

  const classified = [
    ['400', httpError(400), 'SHEETS_API_ERROR', /寫入 Google Sheets 失敗.*保護/],
    ['401', httpError(401), 'SHEETS_AUTH', /金鑰/],
    ['403', httpError(403), 'SHEET_PERMISSION', /編輯者/],
    ['404', httpError(404), 'SHEET_NOT_FOUND', /匯入時的試算表/],
    ['429', httpError(429), 'SHEETS_API_ERROR', /寫入/],
    ['500', httpError(500), 'SHEETS_API_ERROR', /寫入/],
    ['網路錯誤', Object.assign(new Error(SECRET), { code: 'ECONNRESET' }), 'SHEETS_API_ERROR', /寫入/],
    ['invalid_grant', httpError(400, { error: 'invalid_grant' }), 'SHEETS_AUTH', /金鑰/],
    ['私鑰無效', Object.assign(new Error(SECRET), { code: 'ERR_OSSL_UNSUPPORTED' }), 'SHEETS_AUTH', /金鑰/],
  ];
  for (const [name, thrown, code, message] of classified) {
    for (const where of ['getError', 'writeError']) {
      test(`${name}（${where}）→ ${code}`, async () => {
        const error = await failureOf({ api: fakeApi({ [where]: thrown }) });
        assert.equal(error.code, code);
        assert.match(error.message, message);
      });
    }
  }

  for (const hang of ['get', 'write']) {
    test(`${hang} 不回應時逾時，提示確認後重試`, async () => {
      const api = fakeApi({ hang });
      const error = await failureOf({ api, timeoutMs: 30 });
      assert.equal(error.code, 'SHEETS_API_ERROR');
      assert.match(error.message, /可能已經寫入/);
      assert.equal(api.calls.at(-1).options.signal.aborted, true);
    });
  }

  test('讀取逾時後即使回應到達也不寫入', async () => {
    const api = fakeApi();
    let release;
    const original = api.spreadsheets.get;
    api.spreadsheets.get = (params, options) =>
      new Promise((resolve) => {
        release = () => resolve(original(params, options));
      });
    await failureOf({ api, timeoutMs: 30 });
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(writes(api).length, 0);
  });

  test('金鑰不可用 → SHEETS_AUTH，提示檢查網路磁碟', async (t) => {
    const name = 'GOOGLE_APPLICATION_CREDENTIALS';
    const before = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (before !== undefined) process.env[name] = before;
    });
    const error = await failureOf({});
    assert.equal(error.code, 'SHEETS_AUTH');
    // 金鑰放在網路磁碟時，斷網會讓金鑰讀不到（手動驗收發現）
    assert.match(error.message, /網路磁碟/);
  });
});

// ---------------------------------------------------------------------------
// US3：路由錯誤（T017）
// ---------------------------------------------------------------------------
describe('US3 POST /api/export 失敗', () => {
  const failWith = (code) => async () => ({ ok: false, error: { code, message: `訊息 ${code}` } });
  const exportLogs = () =>
    console.log.mock.calls.map((c) => c.arguments.join(' ')).filter((l) => l.startsWith('[export]'));

  for (const phase of ['NOT_IMPORTED', 'READY', 'ANSWERING']) {
    test(`${phase} 回 409，不呼叫 client`, async (t) => {
      const sheets = fakeSheets();
      const server = await startServer(t, sheets);
      advance(server.activity, phase);
      const res = await server.post();
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'INVALID_PHASE');
      assert.match(res.body.error.message, /結束後才能匯出/);
      assert.equal(sheets.calls.length, 0);
      assert.equal(server.activity.phase, phase);
    });
  }

  test('壞 JSON → 400 INVALID_INPUT', async (t) => {
    const sheets = fakeSheets();
    const server = await startServer(t, sheets);
    advance(server.activity);
    const res = await server.post('{壞');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_INPUT');
    assert.equal(sheets.calls.length, 0);
  });

  for (const [code, status] of [
    ['INVALID_INPUT', 400],
    ['SHEET_NOT_FOUND', 502],
    ['SHEET_PERMISSION', 502],
    ['SHEETS_AUTH', 502],
    ['SHEETS_API_ERROR', 502],
  ]) {
    test(`${code} → ${status}，結果保留，log 只有代碼`, async (t) => {
      const server = await startServer(t, fakeSheets(failWith(code)));
      advance(server.activity);
      const before = server.activity.getResults();
      const res = await server.post();
      assert.equal(res.status, status);
      assert.deepEqual(res.body, { ok: false, error: { code, message: `訊息 ${code}` } });
      assert.deepEqual(server.activity.getResults(), before);
      assert.deepEqual(exportLogs(), [`[export] 失敗：${code}`]);
    });
  }

  test('client 拋出例外 → 500，不外洩內容', async (t) => {
    const errors = t.mock.method(console, 'error', () => {});
    const server = await startServer(
      t,
      fakeSheets(async () => {
        throw new Error('FAKE-SECRET');
      }),
    );
    advance(server.activity);
    const res = await server.post();
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, 'INTERNAL_ERROR');
    const logged = JSON.stringify([res.body, errors.mock.calls.map((c) => c.arguments), exportLogs()]);
    assert.equal(logged.includes('FAKE-SECRET'), false);
  });

  test('失敗後重試成功', async (t) => {
    let attempts = 0;
    const server = await startServer(
      t,
      fakeSheets(async () => {
        attempts += 1;
        return attempts === 1 ? failWith('SHEET_PERMISSION')() : { ok: true, data: { writtenCount: 2 } };
      }),
    );
    advance(server.activity);
    assert.equal((await server.post()).status, 502);
    assert.deepEqual((await server.post()).body, { ok: true, data: { writtenCount: 2 } });
  });
});
