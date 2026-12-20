// PMXChat 本地服务：静态页面 + REST API + SSE 事件流 + LLM/TTS/ASR/AstrBot 编排
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROOT, WEB_DIR, ASSETS_DIR, MOTIONS_DIR, SCENES_DIR, loadConfig, saveConfig, maskConfig, unmaskConfig, deepMerge,
} from './config.mjs';
import { blendToGLB } from './blend.mjs';
import { ChatSession, testLLM } from './llm.mjs';
import { TTSService } from './tts.mjs';
import { transcribe } from './asr.mjs';
import { AstrBotClient, discoverLocalAstrBot } from './astrbot.mjs';
import { BUILTIN_MOTIONS, BUILTIN_MOTION_NAMES } from './motions.mjs';
import {
  createTagParser, createSentenceSplitter, parseTags, isSpeakable,
} from './tags.mjs';
import {
  scanAssets, motionNames, emotionNames, saveUpload, saveModelInfo, getModelInfo, safeJoin,
} from './assets.mjs';

const VERSION = '1.0.0';
const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

let config = loadConfig();
const session = new ChatSession();
const tts = new TTSService(() => config);
const astrbot = new AstrBotClient(() => config);

// ---------------------------------------------------------------- SSE
const sseClients = new Set();
function broadcast(type, payload = {}) {
  const line = `data: ${JSON.stringify({ type, ...payload })}\n\n`;
  for (const res of sseClients) {
    try { res.write(line); } catch { /* 忽略损坏的连接 */ }
  }
}
const heartbeat = setInterval(() => {
  for (const res of sseClients) { try { res.write(': ping\n\n'); } catch {} }
}, 15000);
heartbeat.unref?.();

// ---------------------------------------------------------------- 对话状态
let roundSeq = 0;
let activeChat = null; // { id, controller, aborted, clean, tags, seq }
let ttsChain = Promise.resolve();

function newId() {
  roundSeq += 1;
  return 'm' + Date.now().toString(36) + roundSeq.toString(36);
}

function enqueueTts(task) {
  ttsChain = ttsChain.then(async () => {
    if (task.isCancelled?.()) return;
    try {
      const r = await tts.synthesize(task.text);
      if (task.isCancelled?.()) return;
      if (r) {
        broadcast('tts:ready', {
          id: task.id, seq: task.seq, url: r.url, text: task.text,
          emotion: task.emotion || '', engine: r.engine,
          ...(r.fallbackFrom ? { fallbackFrom: r.fallbackFrom, fallbackReason: r.fallbackReason || '' } : {}),
        });
      }
    } catch (e) {
      if (!task.isCancelled?.()) {
        broadcast('tts:error', { id: task.id, seq: task.seq, text: task.text, message: e?.message || String(e) });
      }
    }
  }).catch(() => {});
}

function abortActiveChat(reason = 'aborted') {
  const cur = activeChat;
  if (!cur) return;
  activeChat = null;
  cur.aborted = true;
  try { cur.controller.abort(); } catch {}
  broadcast('chat:done', { id: cur.id, text: cur.clean.trim(), tags: cur.tags, aborted: true, reason });
}

function currentModelInfo() {
  const info = getModelInfo();
  if (info && info.model === config.character.model) return info;
  if (config.character.model) return { model: config.character.model, morphs: [], bones: [] };
  return info || null;
}

function startDirectChat(text) {
  abortActiveChat('new-message');
  const id = newId();
  const controller = new AbortController();
  const state = { id, controller, aborted: false, clean: '', tags: [], seq: 0 };
  activeChat = state;
  const cfg = config;
  let lastEmotion = '';

  broadcast('chat:start', { id, mode: 'direct' });

  const splitter = createSentenceSplitter((sentence) => {
    if (state.aborted) return;
    if (!cfg.tts.enabled || cfg.tts.engine === 'off') return;
    const s = sentence.replace(/\s+/g, ' ').trim();
    if (!isSpeakable(s)) return;
    enqueueTts({ id, seq: state.seq++, text: s, emotion: lastEmotion, isCancelled: () => state.aborted });
  }, { maxLen: 58 });

  (async () => {
    try {
      await session.chat(text, cfg, {
        motions: [...new Set([...BUILTIN_MOTION_NAMES, ...motionNames()])],
        emotions: emotionNames(cfg),
        modelInfo: currentModelInfo(),
        signal: controller.signal,
        onDelta: (t) => {
          state.clean += t;
          broadcast('chat:delta', { id, text: t });
          splitter.push(t);
        },
        onTag: (tag) => {
          state.tags.push(tag);
          if (tag.type === 'emotion') lastEmotion = tag.name;
          // 注意：payload 里用 kind 而不是 type，否则会覆盖 SSE 事件类型 chat:action
          broadcast('chat:action', { id, kind: tag.type, name: tag.name });
        },
      });
      splitter.flush();
      if (state.aborted) return;
      if (activeChat === state) activeChat = null;
      broadcast('chat:done', { id, text: state.clean.trim(), tags: state.tags, mode: 'direct' });
    } catch (e) {
      try { splitter.flush(); } catch {}
      if (e?.name === 'AbortError' || state.aborted) return;
      if (activeChat === state) activeChat = null;
      broadcast('chat:error', { id, message: e?.message || String(e), text: state.clean.trim(), mode: 'direct' });
    }
  })();

  return id;
}

/** AstrBot 调用 send_private_msg / send_group_msg 时，把回复作为角色发言输出 */
function onAstrBotMessage(msg) {
  const rawText = (msg.text || '').trim();
  if (!rawText) return;
  const { text: clean, tags } = parseTags(rawText);
  if (!clean.trim() && tags.length) {
    for (const tag of tags) broadcast('avatar:action', { kind: tag.type, name: tag.name, source: 'astrbot' });
    return;
  }
  const id = newId();
  broadcast('chat:start', { id, mode: 'astrbot', source: msg.messageType === 'group' ? 'group' : 'private' });
  broadcast('chat:delta', { id, text: clean });
  for (const tag of tags) broadcast('chat:action', { id, kind: tag.type, name: tag.name });
  broadcast('chat:done', { id, text: clean.trim(), tags, mode: 'astrbot' });

  if (config.tts.enabled && config.tts.engine !== 'off') {
    const emotion = tags.find((t) => t.type === 'emotion')?.name || '';
    const sentences = [];
    const sp = createSentenceSplitter((s) => sentences.push(s.replace(/\s+/g, ' ').trim()), { maxLen: 58 });
    sp.push(clean);
    sp.flush();
    let seq = 0;
    for (const s of sentences) {
      if (!isSpeakable(s)) continue;
      enqueueTts({ id, seq: seq++, text: s, emotion, isCancelled: () => false });
    }
  }
}

astrbot.on('status', (st) => broadcast('astrbot:status', st));
astrbot.on('message', (msg) => {
  try { onAstrBotMessage(msg); } catch (e) { console.error('[astrbot] 处理回复失败：', e); }
});

// ---------------------------------------------------------------- HTTP 工具
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.bmp': 'image/bmp',
  '.tga': 'image/x-tga', '.sph': 'application/octet-stream', '.spa': 'application/octet-stream',
  '.pmx': 'application/octet-stream', '.pmd': 'application/octet-stream', '.vmd': 'application/octet-stream',
  '.vpd': 'application/json', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.webm': 'audio/webm', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
};

function sendJson(res, obj, status = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, 8 * 1024 * 1024);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new Error('请求体不是合法 JSON'); }
}

function serveStatic(req, res, baseDir, relPath, { cache = false } = {}) {
  let decoded;
  try { decoded = decodeURIComponent(relPath); } catch { res.writeHead(400); res.end('Bad Request'); return; }
  const full = path.resolve(baseDir, '.' + path.sep + decoded.replace(/^\/+/, ''));
  const baseResolved = path.resolve(baseDir);
  if (full !== baseResolved && !full.startsWith(baseResolved + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 Not Found'); return; }
    const ext = path.extname(full).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': cache ? 'public, max-age=3600' : 'no-cache',
      'Accept-Ranges': 'none',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(full);
    stream.on('error', () => { try { res.destroy(); } catch {} });
    stream.pipe(res);
  });
}

// ---------------------------------------------------------------- API 路由
async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Audio-Mime,X-Audio-Name',
    });
    res.end();
    return;
  }

  if (p === '/api/health' && method === 'GET') {
    sendJson(res, { ok: true, version: VERSION, name: 'PMXChat' });
    return;
  }

  if (p === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    res.write('retry: 2000\n\n');
    res.write(`data: ${JSON.stringify({ type: 'hello', state: buildState() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => { sseClients.delete(res); });
    return;
  }

  if (p === '/api/state' && method === 'GET') {
    sendJson(res, buildState());
    return;
  }

  if (p === '/api/config' && method === 'GET') {
    sendJson(res, maskConfig(config));
    return;
  }

  if (p === '/api/config' && method === 'POST') {
    const patch = await readJson(req);
    const before = JSON.stringify({
      enabled: config.astrbot.enabled, wsUrl: config.astrbot.wsUrl, token: config.astrbot.token,
      selfId: config.astrbot.selfId, userId: config.astrbot.userId, groupId: config.astrbot.groupId,
      userNickname: config.astrbot.userNickname, botNickname: config.astrbot.botNickname, groupName: config.astrbot.groupName,
    });
    const cleaned = unmaskConfig(patch, config);
    config = deepMerge(config, cleaned);
    // 情绪表整体替换（不做深合并，否则删不掉键）
    if (patch?.character?.emotions && typeof patch.character.emotions === 'object') {
      const emo = {};
      for (const [k, v] of Object.entries(patch.character.emotions)) {
        if (k === 'neutral') { emo.neutral = Array.isArray(v) ? v.map(String) : []; continue; }
        emo[k] = Array.isArray(v) ? v.map(String) : [];
      }
      config.character.emotions = emo;
    }
    saveConfig(config);
    const after = JSON.stringify({
      enabled: config.astrbot.enabled, wsUrl: config.astrbot.wsUrl, token: config.astrbot.token,
      selfId: config.astrbot.selfId, userId: config.astrbot.userId, groupId: config.astrbot.groupId,
      userNickname: config.astrbot.userNickname, botNickname: config.astrbot.botNickname, groupName: config.astrbot.groupName,
    });
    if (before !== after) {
      if (config.astrbot.enabled) astrbot.restart(); else astrbot.stop();
    }
    broadcast('config:updated', maskConfig(config));
    sendJson(res, { ok: true, ...maskConfig(config), astrbot: astrbot.getStatus() });
    return;
  }

  if (p === '/api/assets' && method === 'GET') {
    sendJson(res, scanAssets());
    return;
  }

  if (p === '/api/assets/upload' && method === 'POST') {
    const dirName = url.searchParams.get('dir') || '';
    const rel = url.searchParams.get('path') || '';
    const buf = await readBody(req, 300 * 1024 * 1024);
    const saved = saveUpload(dirName, rel, buf);
    sendJson(res, { ok: true, ...saved });
    return;
  }

  if (p === '/api/assets/delete' && method === 'POST') {
    // 只允许删除 assets/motions 下的 .vmd 文件（动作库面板的管理按钮）
    const body = await readJson(req);
    if (body.dir !== 'motions') { sendJson(res, { ok: false, error: '只允许删除 motions 目录下的动作' }, 400); return; }
    try {
      const rel = String(body.rel || '').replace(/^motions\//, '');
      if (!/\.vmd$/i.test(rel)) throw new Error('只能删除 .vmd 动作文件');
      const full = safeJoin(MOTIONS_DIR, rel);
      if (!fs.existsSync(full)) throw new Error('文件不存在');
      fs.unlinkSync(full);
      sendJson(res, { ok: true, rel: 'motions/' + rel });
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 400);
    }
    return;
  }

  if (p === '/api/blend/import' && method === 'POST') {
    // 拆包 .blend：解析网格对象/材质/变换 → 导出 .glb 存到 assets/scenes，舞台直接作为场景加载
    const rawName = String(url.searchParams.get('name') || 'scene.blend');
    try {
      if (!/\.blend$/i.test(rawName)) throw new Error('只支持 .blend 文件');
      const buf = await readBody(req, 1024 * 1024 * 1024);
      if (buf.length < 12) throw new Error('文件为空或不是有效的 .blend');
      const { glb, scene } = blendToGLB(buf);
      let base = rawName.replace(/\.blend$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 60) || 'scene';
      fs.mkdirSync(SCENES_DIR, { recursive: true });
      let fileName = base + '.glb';
      for (let i = 2; fs.existsSync(path.join(SCENES_DIR, fileName)); i++) fileName = `${base}-${i}.glb`;
      const glbPath = path.join(SCENES_DIR, fileName);
      fs.writeFileSync(glbPath, glb);
      const rel = 'scenes/' + fileName;
      const meta = { name: base, rel, blendVersion: scene.version, stats: scene.stats, glbBytes: glb.length, createdAt: Date.now() };
      try { fs.writeFileSync(glbPath.replace(/\.glb$/i, '.json'), JSON.stringify(meta, null, 2)); } catch {}
      const st = fs.statSync(glbPath);
      sendJson(res, {
        ok: true, meta,
        scene: { name: base, file: fileName, rel, dir: '', ext: 'glb', size: st.size, mtime: st.mtimeMs, url: '/assets/' + rel.split('/').map(encodeURIComponent).join('/') },
      });
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 400);
    }
    return;
  }

  if (p === '/api/scenes/delete' && method === 'POST') {
    const body = await readJson(req);
    try {
      const rel = String(body.rel || '').replace(/^scenes\//, '');
      if (!/\.glb$/i.test(rel)) throw new Error('只能删除 .glb 场景文件');
      const full = safeJoin(SCENES_DIR, rel);
      if (!fs.existsSync(full)) throw new Error('场景文件不存在');
      fs.unlinkSync(full);
      try { fs.unlinkSync(full.replace(/\.glb$/i, '.json')); } catch {}
      sendJson(res, { ok: true, rel: 'scenes/' + rel });
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 400);
    }
    return;
  }

  if (p === '/api/modelinfo' && method === 'POST') {
    const info = await readJson(req);
    sendJson(res, { ok: true, modelInfo: saveModelInfo(info) });
    return;
  }

  if (p === '/api/actions' && method === 'GET') {
    const vmd = scanAssets().motions.map((m) => ({ name: m.name, rel: m.rel, url: m.url, source: 'vmd' }));
    sendJson(res, {
      motionNames: [...new Set([...BUILTIN_MOTION_NAMES, ...vmd.map((m) => m.name)])],
      builtinMotions: BUILTIN_MOTIONS,
      motions: vmd,
      emotions: emotionNames(config),
      emotionsMap: config.character.emotions,
      modelInfo: currentModelInfo(),
    });
    return;
  }

  if (p === '/api/action' && method === 'POST') {
    const body = await readJson(req);
    const kind = body.type === 'action' ? 'action' : 'emotion';
    const name = String(body.name || '').trim();
    if (!name) { sendJson(res, { ok: false, error: '缺少 name' }, 400); return; }
    broadcast('avatar:action', { kind, name, external: true });
    sendJson(res, { ok: true, kind, name });
    return;
  }

  if (p === '/api/chat' && method === 'POST') {
    const body = await readJson(req);
    const text = String(body.text || '').trim();
    if (!text) { sendJson(res, { ok: false, error: '消息不能为空' }, 400); return; }
    if (config.mode === 'astrbot') {
      try {
        const r = astrbot.sendUserMessage(text);
        sendJson(res, { ok: true, id: 'u' + r.messageId, mode: 'astrbot' });
      } catch (e) {
        sendJson(res, { ok: false, error: e?.message || String(e) }, 409);
      }
      return;
    }
    const id = startDirectChat(text);
    sendJson(res, { ok: true, id, mode: 'direct' });
    return;
  }

  if (p === '/api/chat/stop' && method === 'POST') {
    abortActiveChat('user-stop');
    sendJson(res, { ok: true });
    return;
  }

  if (p === '/api/chat/reset' && method === 'POST') {
    abortActiveChat('reset');
    session.reset();
    broadcast('chat:reset', {});
    sendJson(res, { ok: true });
    return;
  }

  if (p === '/api/tts' && method === 'POST') {
    const body = await readJson(req);
    const text = String(body.text || '').trim();
    if (!text) { sendJson(res, { ok: false, error: '缺少 text' }, 400); return; }
    try {
      const r = await tts.synthesize(text, { voice: body.voice });
      if (!r) { sendJson(res, { ok: false, error: 'TTS 已关闭' }, 400); return; }
      sendJson(res, {
        ok: true, url: r.url, engine: r.engine,
        ...(r.fallbackFrom ? { fallbackFrom: r.fallbackFrom, fallbackReason: r.fallbackReason || '' } : {}),
      });
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 502);
    }
    return;
  }

  if (p === '/api/voices' && method === 'GET') {
    sendJson(res, await tts.listVoices());
    return;
  }

  if (p === '/api/asr' && method === 'POST') {
    const mime = req.headers['x-audio-mime'] || 'audio/webm';
    const filename = req.headers['x-audio-name'] || 'speech.webm';
    const buf = await readBody(req, 30 * 1024 * 1024);
    try {
      const r = await transcribe(config, buf, { filename: String(filename), mime: String(mime) });
      sendJson(res, { ok: true, text: r.text });
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 502);
    }
    return;
  }

  if (p === '/api/test/llm' && method === 'POST') {
    const body = await readJson(req);
    try {
      const r = await testLLM(config, body.llm);
      sendJson(res, r);
    } catch (e) {
      sendJson(res, { ok: false, error: e?.message || String(e) }, 502);
    }
    return;
  }

  if (p === '/api/astrbot/status' && method === 'GET') {
    sendJson(res, astrbot.getStatus());
    return;
  }

  if (p === '/api/astrbot/discover' && method === 'GET') {
    try {
      sendJson(res, await discoverLocalAstrBot());
    } catch (e) {
      sendJson(res, { found: false, error: e?.message || String(e) });
    }
    return;
  }

  if (p === '/api/astrbot/connect' && method === 'POST') {
    let body = {};
    try { body = await readJson(req); } catch { body = {}; }
    config.astrbot.enabled = true;
    // 连接 AstrBot 时默认把对话引擎也切过去（传 { switchMode: false } 可只连接不切换）
    if (body.switchMode !== false) config.mode = 'astrbot';
    saveConfig(config);
    astrbot.restart();
    broadcast('config:updated', maskConfig(config));
    sendJson(res, { ok: true, mode: config.mode, status: astrbot.getStatus() });
    return;
  }

  if (p === '/api/astrbot/disconnect' && method === 'POST') {
    config.astrbot.enabled = false;
    saveConfig(config);
    astrbot.stop();
    broadcast('config:updated', maskConfig(config));
    sendJson(res, { ok: true, status: astrbot.getStatus() });
    return;
  }

  sendJson(res, { ok: false, error: `未知接口：${method} ${p}` }, 404);
}

function buildState() {
  const masked = maskConfig(config);
  return {
    ok: true,
    version: VERSION,
    name: 'PMXChat',
    config: masked.config,
    secretsSet: masked.secretsSet,
    astrbot: astrbot.getStatus(),
    assets: scanAssets(),
    builtinMotions: BUILTIN_MOTIONS,
    modelInfo: getModelInfo(),
    activeChat: activeChat ? { id: activeChat.id } : null,
    platform: process.platform,
  };
}

// ---------------------------------------------------------------- 服务器
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const p = url.pathname;
  try {
    if (p.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if ((req.method || 'GET') !== 'GET' && (req.method || 'GET') !== 'HEAD') {
      res.writeHead(405); res.end('Method Not Allowed'); return;
    }
    if (p === '/' || p === '') {
      serveStatic(req, res, WEB_DIR, '/index.html');
      return;
    }
    if (p.startsWith('/assets/')) {
      serveStatic(req, res, ASSETS_DIR, p.slice('/assets'.length), { cache: p.startsWith('/assets/cache/') });
      return;
    }
    if (p === '/favicon.ico') {
      serveStatic(req, res, WEB_DIR, '/favicon.svg');
      return;
    }
    serveStatic(req, res, WEB_DIR, p);
  } catch (e) {
    console.error('[http] 请求出错：', p, e);
    if (!res.headersSent) sendJson(res, { ok: false, error: e?.message || String(e) }, 500);
    else { try { res.end(); } catch {} }
  }
});

export function startServer({ port, host } = {}) {
  const cfg = config.server;
  const wantPort = Number(port ?? process.env.PMXCHAT_PORT ?? process.env.PORT ?? cfg.port) || 8765;
  const wantHost = host || process.env.PMXCHAT_HOST || cfg.host || '127.0.0.1';
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(wantPort, wantHost, () => {
      const addr = server.address();
      const shownHost = wantHost === '0.0.0.0' || wantHost === '::' ? '127.0.0.1' : wantHost;
      const url = `http://${shownHost}:${addr.port}`;
      console.log('');
      console.log('  ✦ PMXChat 已启动');
      console.log(`  本地地址：${url}`);
      console.log(`  模式：${config.mode === 'astrbot' ? 'AstrBot（OneBot v11）' : '直连 LLM'}  |  TTS：${config.tts.enabled ? config.tts.engine : '关闭'}`);
      console.log('  用浏览器打开上面的地址即可使用（推荐 Edge / Chrome）。');
      console.log('');
      if (config.astrbot.enabled) astrbot.start();
      resolve({ server, url, port: addr.port });
    });
  });
}

if (IS_MAIN) {
  startServer().catch((e) => {
    console.error('启动失败：', e?.message || e);
    process.exit(1);
  });
  const shutdown = () => {
    try { astrbot.stop(); } catch {}
    try { server.close(); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export { server, config, session, tts, astrbot, broadcast, buildState };