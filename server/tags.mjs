// 动作协议：解析 LLM 输出里的 [action:xxx] / [emotion:xxx] 标签（流式安全），句子切分、CQ 码清洗
// 协议文档见 docs/ACTION_PROTOCOL.md

const KIND_MAP = {
  action: 'action',
  motion: 'action',
  '动作': 'action',
  emotion: 'emotion',
  '表情': 'emotion',
  '情绪': 'emotion',
};

export const TAG_PREFIXES = [
  'action:', 'action：', 'motion:', 'motion：',
  'emotion:', 'emotion：', '动作:', '动作：', '表情:', '表情：', '情绪:', '情绪：',
];

const TAG_RE = /^\[(action|motion|emotion|动作|表情|情绪)[:：]\s*([^\[\]\n]{1,40})\]$/i;

function plausiblePrefix(buf) {
  // buf 以 '[' 开头且尚未出现 ']'
  if (buf.length > 48) return false;
  const rest = buf.slice(1).toLowerCase().replace(/^\s+/, '');
  if (!rest) return true;
  for (const p of TAG_PREFIXES) {
    const pl = p.toLowerCase();
    if (pl.startsWith(rest)) return true; // 仍可能是标签开头
    if (rest.startsWith(pl)) return true; // 已进入参数部分
  }
  return false;
}

/**
 * 流式标签解析器。
 * onText(chunk) 收到应展示/朗读的纯文本；onTag({type:'action'|'emotion', name}) 收到控制指令。
 */
export function createTagParser({ onText, onTag } = {}) {
  let buf = '';
  const emitText = (t) => { if (t && onText) onText(t); };
  const emitTag = (tag) => { if (onTag) onTag(tag); };

  function drain() {
    for (;;) {
      if (!buf) return;
      const i = buf.indexOf('[');
      if (i === -1) { emitText(buf); buf = ''; return; }
      if (i > 0) { emitText(buf.slice(0, i)); buf = buf.slice(i); }
      const close = buf.indexOf(']');
      if (close !== -1) {
        const candidate = buf.slice(0, close + 1);
        const m = TAG_RE.exec(candidate);
        if (m) {
          const kind = KIND_MAP[m[1].toLowerCase()] || 'emotion';
          const name = m[2].trim();
          buf = buf.slice(close + 1);
          if (name) emitTag({ type: kind, name });
          continue;
        }
        emitText('[');
        buf = buf.slice(1);
        continue;
      }
      if (!plausiblePrefix(buf)) { emitText('['); buf = buf.slice(1); continue; }
      return; // 等待更多分片
    }
  }

  return {
    push(chunk) { if (chunk) { buf += chunk; drain(); } },
    flush() { if (buf) { emitText(buf); buf = ''; } },
  };
}

/** 对完整文本做一次性解析 */
export function parseTags(text) {
  const tags = [];
  let clean = '';
  const p = createTagParser({ onText: (t) => { clean += t; }, onTag: (t) => tags.push(t) });
  p.push(text || '');
  p.flush();
  return { text: clean, tags };
}

const SENT_END = new Set(['。', '！', '？', '!', '?', '…', '～', '~', '\n', '；', ';']);
const SENT_TRAIL = new Set(['”', '’', '"', '）', ')', '】', '」', '』', '》', '…', '！', '？', '!', '?', '。']);
const SOFT_BREAK = new Set(['，', ',', '、', '：', ':', ' ', '—']);

/** 把流式文本切成适合逐句 TTS 的句子 */
export function createSentenceSplitter(onSentence, { maxLen = 60 } = {}) {
  let buf = '';
  function cut(len) {
    const s = buf.slice(0, len).trim();
    buf = buf.slice(len);
    if (s) onSentence(s);
  }
  return {
    push(text) {
      buf += text;
      for (;;) {
        let end = -1;
        for (let i = 0; i < buf.length; i++) {
          if (SENT_END.has(buf[i])) { end = i + 1; break; }
        }
        if (end !== -1) {
          while (end < buf.length && SENT_TRAIL.has(buf[end])) end++;
          cut(end);
          continue;
        }
        if (buf.length > maxLen) {
          let idx = -1;
          for (let i = Math.min(buf.length - 1, maxLen); i >= Math.floor(maxLen / 3); i--) {
            if (SOFT_BREAK.has(buf[i])) { idx = i + 1; break; }
          }
          cut(idx > 0 ? idx : maxLen);
          continue;
        }
        break;
      }
    },
    flush() {
      const s = buf.trim();
      buf = '';
      if (s) onSentence(s);
    },
  };
}

/** 是否有可朗读内容（去掉纯标点/空白） */
export function isSpeakable(text) {
  return /[\p{L}\p{N}]/u.test(text || '');
}

/** 清洗 OneBot CQ 码，返回纯文本 */
export function stripCQ(text) {
  return String(text || '')
    .replace(/\[CQ:[^\]]*\]/g, '')
    .replace(/&#91;/g, '[')
    .replace(/&#93;/g, ']')
    .replace(/&#44;/g, ',')
    .replace(/&amp;/g, '&')
    .trim();
}

/** OneBot 消息段 / CQ 字符串 → 纯文本 */
export function oneBotMessageToText(message) {
  if (typeof message === 'string') return stripCQ(message);
  if (!Array.isArray(message)) return String(message ?? '');
  let out = '';
  for (const seg of message) {
    if (!seg || typeof seg !== 'object') continue;
    const data = seg.data || {};
    switch (seg.type) {
      case 'text': out += data.text || ''; break;
      case 'at': out += `@${data.qq || ''} `; break;
      case 'face': out += ''; break;
      case 'image': out += '[图片]'; break;
      case 'record': out += '[语音]'; break;
      case 'reply': break;
      default: break;
    }
  }
  return stripCQ(out);
}