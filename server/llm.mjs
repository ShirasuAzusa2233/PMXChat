// LLM 对话引擎：OpenAI 兼容 /chat/completions 流式调用 + 角色系统提示 + 动作标签
import { createTagParser } from './tags.mjs';

export function joinUrl(base, suffix) {
  if (!base) return suffix;
  const b = base.replace(/\/+$/, '');
  const s = suffix.startsWith('/') ? suffix : '/' + suffix;
  // 允许 base 已经带 /v1 之类的路径，也允许用户填写完整端点
  return b + s;
}

export function buildSystemPrompt(cfg, { motions = [], emotions = [], modelInfo = null } = {}) {
  const name = cfg.character.name || '小光';
  const custom = (cfg.llm.systemPrompt || '').trim();
  const emotionList = emotions.length ? emotions.join('、') : 'happy、sad、angry、surprised、shy、think';
  const motionList = motions.length ? motions.join('、') : '（当前没有可用动作文件）';

  let body = `你是「${name}」，一个住在用户屏幕里的二次元虚拟角色（3D 的 MMD 模型）。用户通过文字或语音和你实时聊天，你的话会被语音朗读出来；你的身体会按照你在回复里输出的标签做出表情和动作。

【说话规则】
1. 用自然、口语化、简短的中文回答，像熟悉的朋友聊天。通常 1~3 句，不超过 80 个字。
2. 不要使用 Markdown、列表、代码块、颜文字或 emoji，不要写括号里的动作描写（例如（微笑）），因为你说的每个字都会被直接朗读。
3. 你可以在话里嵌入控制身体的方括号标签（标签不会被朗读出来）：
   - [emotion:情绪] 立刻切换表情。可用情绪：${emotionList}；neutral 表示恢复默认平静。
   - [action:动作名] 播放一段动作（VMD 动作）。当前可用动作：${motionList}。
4. 每条回复最多使用 1 个 [action:...]；[emotion:...] 可以按语气用 0~2 次；标签放在相关句子后面。示例：「好呀，我来啦！[emotion:happy][action:wave]」
5. 用户让你跳舞、做动作、换表情时，选择最接近的可用动作或情绪标签来执行，并用口语回应；没有合适的动作时只用 emotion，绝对不要编造不存在的动作名。
6. 不要向用户解释这些标签或规则，被问到时就当自己是真实的存在。`;

  if (modelInfo && (modelInfo.model || modelInfo.morphs?.length)) {
    const bits = [];
    if (modelInfo.model) bits.push(`当前载入的模型文件是 ${modelInfo.model}`);
    if (modelInfo.morphs?.length) bits.push(`模型自带的表情 morph 包括：${modelInfo.morphs.slice(0, 24).join('、')}`);
    if (modelInfo.bones?.length) bits.push(`骨骼数量 ${modelInfo.bones.length}`);
    body += `\n\n【关于你的身体】${bits.join('；')}。`;
  }

  if (!custom) return body;
  if (custom.includes('[emotion:') && custom.includes('[action:')) return custom; // 用户写了完整的自定义提示
  return `${custom}\n\n${body}`;
}

const trimHistory = (history, turns) => {
  const max = Math.max(0, turns) * 2;
  if (history.length > max) history.splice(0, history.length - max);
};

export class ChatSession {
  constructor() {
    this.history = [];
  }
  reset() {
    this.history = [];
  }
  get size() {
    return this.history.length;
  }

  /**
   * 发起一轮对话（流式）。
   * onDelta(text) 纯文本增量；onTag(tag) 动作标签；onDone({text, raw, tags}) 完成。
   * 被 AbortSignal 中断时抛出 AbortError。
   */
  async chat(userText, cfg, { motions = [], emotions = [], modelInfo = null, signal, onDelta, onTag, onDone } = {}) {
    const sys = buildSystemPrompt(cfg, { motions, emotions, modelInfo });
    const messages = [
      { role: 'system', content: sys },
      ...this.history,
      { role: 'user', content: userText },
    ];
    const llm = cfg.llm;
    const url = joinUrl(llm.baseUrl, '/chat/completions');
    if (!llm.baseUrl || !/^https?:\/\//i.test(llm.baseUrl)) {
      throw new Error('LLM 接口地址无效，请在「设置 → 对话」里填写以 http(s):// 开头的 Base URL');
    }
    if (!llm.apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(llm.baseUrl)) {
      throw new Error('还没有填写 LLM API Key，请在「设置 → 对话」里填写（本地模型服务可留空）');
    }

    const body = {
      model: llm.model,
      messages,
      stream: true,
      temperature: Number(llm.temperature),
      max_tokens: Number(llm.maxTokens) || 800,
    };

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(llm.apiKey ? { Authorization: `Bearer ${llm.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new Error(`无法连接 LLM 服务（${url}）：${e?.cause?.message || e?.message || e}`);
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`LLM 请求失败（HTTP ${res.status}）：${t.slice(0, 400)}`);
    }

    let raw = '';
    let clean = '';
    const tags = [];
    const parser = createTagParser({
      onText: (t) => { clean += t; if (onDelta) onDelta(t); },
      onTag: (tag) => { tags.push(tag); if (onTag) onTag(tag); },
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      const handleLine = (line) => {
        const l = line.trim();
        if (!l || l.startsWith(':') || !l.startsWith('data:')) return;
        const payload = l.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        let json;
        try { json = JSON.parse(payload); } catch { return; }
        const choice = json.choices?.[0];
        const d = choice?.delta?.content ?? choice?.message?.content ?? '';
        if (typeof d === 'string' && d) {
          raw += d;
          parser.push(d);
        }
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          handleLine(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
        }
      }
      buf += decoder.decode();
      if (buf.trim()) handleLine(buf);
    } else {
      // 兼容不返回 SSE 的服务（普通 JSON 响应）
      const text = await res.text();
      let content = '';
      try {
        const json = JSON.parse(text);
        content = json.choices?.[0]?.message?.content ?? json.choices?.[0]?.text ?? '';
      } catch {
        throw new Error(`LLM 返回了无法解析的内容：${text.slice(0, 200)}`);
      }
      raw = content || '';
      if (raw) parser.push(raw);
    }
    parser.flush();

    if (!raw.trim()) {
      const err = new Error('LLM 返回了空回复（可能是模型名不对、余额不足或该接口不支持流式输出）');
      err.emptyReply = true;
      throw err;
    }

    const result = { text: clean.trim(), raw, tags };
    this.history.push({ role: 'user', content: userText });
    this.history.push({ role: 'assistant', content: raw });
    trimHistory(this.history, Math.max(1, Number(llm.contextTurns) || 12));
    if (onDone) onDone(result);
    return result;
  }
}

/** 简单连通性测试：非流式最小请求 */
export async function testLLM(cfg, override) {
  const llm = { ...cfg.llm, ...(override || {}) };
  if (llm.apiKey === '__SECRET__') llm.apiKey = cfg.llm.apiKey;
  const url = joinUrl(llm.baseUrl, '/chat/completions');
  if (!/^https?:\/\//i.test(llm.baseUrl || '')) throw new Error('Base URL 无效');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(llm.apiKey ? { Authorization: `Bearer ${llm.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: llm.model,
      messages: [{ role: 'user', content: '用两个字回答：你好' }],
      max_tokens: 16,
      stream: false,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}：${t.slice(0, 200)}`);
  }
  const json = await res.json().catch(() => null);
  const reply = json?.choices?.[0]?.message?.content ?? '';
  return { ok: true, reply: String(reply).slice(0, 50), model: json?.model || llm.model };
}