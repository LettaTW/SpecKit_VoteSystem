'use strict';

/**
 * 伺服器接線：Express 靜態頁面 + Socket.IO，依固定順序載入四個 feature 模組。
 * 介面依 docs/interfaces.md 第 5 節；001 內部補充 ctx.emitTo（contracts/server-ctx.md）。
 */

const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const { Activity } = require('./activity');

/** 模組載入順序固定：roles → import → buzz → export（phase 一定最先送出） */
function defaultModules() {
  return [
    require('./features/roles'),
    require('./features/import'),
    require('./features/buzz'),
    require('./features/export'),
  ];
}

function audienceOf(socket) {
  return { role: socket.data.role, group: socket.data.group };
}

/**
 * 與網路無關的核心：建立 ctx、處理新連線、掛 REST 路由。
 * @param {object} deps
 * @param {Activity} deps.activity
 * @param {object[]} deps.modules
 * @param {() => Iterable<object>} deps.listAll        目前所有連線
 * @param {(room: string) => Iterable<object>} deps.listRoom  某個 room 內的連線
 */
function createHub({ activity, modules, listAll, listRoom }) {
  /** 對單一連線依模組順序送出各自負責的狀態；每個模組前重新計算 audience（research R5） */
  function emitTo(socket) {
    for (const m of modules) {
      if (typeof m.emitState === 'function') m.emitState(socket, audienceOf(socket), ctx);
    }
  }

  const ctx = {
    activity,
    publishAll() {
      for (const socket of listAll()) emitTo(socket);
    },
    publishTeacher() {
      for (const socket of listRoom('teacher')) emitTo(socket);
    },
    publishGroup(group) {
      for (const socket of listRoom(`group:${group}`)) emitTo(socket);
    },
    emitTo,
  };

  function connect(socket) {
    socket.data.role = 'guest';
    socket.data.group = null;
    for (const m of modules) {
      if (typeof m.registerSocket === 'function') m.registerSocket(socket, ctx);
    }
    emitTo(socket);
  }

  function registerRoutes(app) {
    for (const m of modules) {
      if (typeof m.registerRoutes === 'function') m.registerRoutes(app, ctx);
    }
  }

  return { ctx, connect, registerRoutes };
}

/** 建立完整伺服器（尚未 listen） */
function createServer({ modules = defaultModules() } = {}) {
  const activity = new Activity({
    onPhaseChange: (from, to) => console.log(`[activity] ${from} → ${to}`),
  });

  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer);
  const nsp = io.of('/');

  // 同步走訪連線（research R4），保證同一次推送中 phase 最先送出
  const hub = createHub({
    activity,
    modules,
    listAll: () => [...nsp.sockets.values()],
    listRoom: (room) => {
      const ids = nsp.adapter.rooms.get(room);
      if (!ids) return [];
      return [...ids].map((id) => nsp.sockets.get(id)).filter(Boolean);
    },
  });

  hub.registerRoutes(app);
  io.on('connection', (socket) => hub.connect(socket));

  return { app, httpServer, io, activity, ctx: hub.ctx };
}

module.exports = { createServer, createHub };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { httpServer } = createServer();
  httpServer.listen(port, () => {
    console.log(`課堂搶答系統已啟動：http://localhost:${port}`);
  });
}
