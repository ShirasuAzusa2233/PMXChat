// 动作协议解析 / 句子切分 / CQ 清洗 单元测试
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTagParser, parseTags, createSentenceSplitter, isSpeakable, stripCQ, oneBotMessageToText } from '../server/tags.mjs';

test('parseTags：提取英文/中文标签并返回干净文本', () => {
  const r = parseTags('好呀，我来啦！[emotion:happy][action:wave]今天想聊点什么？');
  assert.equal(r.text, '好呀，我来啦！今天想聊点什么？');
  assert.deepEqual(r.tags, [
    { type: 'emotion', name: 'happy' },
    { type: 'action', name: 'wave' },
  ]);
});

test('parseTags：中文标签名与全角冒号、motion 别名', () => {
  const r = parseTags('看招[动作：dance][表情: shy][motion:nod]');
  assert.equal(r.text, '看招');
  assert.deepEqual(r.tags, [
    { type: 'action', name: 'dance' },
    { type: 'emotion', name: 'shy' },
    { type: 'action', name: 'nod' },
  ]);
});

test('createTagParser：标签被拆到多个流式分片也能正确解析', () => {
  let text = '';
  const tags = [];
  const p = createTagParser({ onText: (t) => { text += t; }, onTag: (t) => tags.push(t) });
  for (const chunk of ['你好', '[emo', 'tion:ha', 'ppy][act', 'ion:wa', 've]', '呀', '～']) p.push(chunk);
  p.flush();
  assert.equal(text, '你好呀～');
  assert.deepEqual(tags, [{ type: 'emotion', name: 'happy' }, { type: 'action', name: 'wave' }]);
});

test('createTagParser：普通方括号不当成标签（表情符号/引用保留）', () => {
  const r = parseTags('[哈哈] 这不是标签 [1] 也不是');
  assert.equal(r.text, '[哈哈] 这不是标签 [1] 也不是');
  assert.deepEqual(r.tags, []);
});

test('createTagParser：未闭合的标签开头在 flush 时原样输出', () => {
  assert.equal(parseTags('你好[emo').text, '你好[emo');
  assert.equal(parseTags('你好[action:wave').text, '你好[action:wave');
  assert.equal(parseTags('结尾的[').text, '结尾的[');
});

test('createTagParser：空名字的标签被丢弃而不是输出垃圾', () => {
  const r = parseTags('a[emotion: ]b');
  assert.equal(r.text, 'ab');
  assert.deepEqual(r.tags, []);
});

test('createSentenceSplitter：按句末标点切分并保留后续语气符号', () => {
  const out = [];
  const sp = createSentenceSplitter((s) => out.push(s));
  sp.push('第一句。第二句！第三句还没');
  assert.deepEqual(out, ['第一句。', '第二句！']);
  sp.push('结束……真的！');
  assert.deepEqual(out, ['第一句。', '第二句！', '第三句还没结束……', '真的！']);
  sp.push('尾巴没有标点');
  sp.flush();
  assert.deepEqual(out.at(-1), '尾巴没有标点');
});

test('createSentenceSplitter：超长句子在软停顿处或 maxLen 处切开', () => {
  const out = [];
  const sp = createSentenceSplitter((s) => out.push(s), { maxLen: 12 });
  sp.push('一二三四五，六七八九十十一十二十三');
  sp.flush();
  assert.ok(out.length >= 2, `应当至少切出两段：${JSON.stringify(out)}`);
  assert.ok(out.every((s) => s.length <= 12), `每段不超过 maxLen：${JSON.stringify(out)}`);
  assert.ok(out[0].endsWith('，'), `优先在逗号后切开：${JSON.stringify(out)}`);
  assert.equal(out.join(''), '一二三四五，六七八九十十一十二十三');

  // 没有任何软停顿的长句：在 maxLen 处硬切
  const out2 = [];
  const sp2 = createSentenceSplitter((s) => out2.push(s), { maxLen: 5 });
  sp2.push('abcdefghijkl');
  sp2.flush();
  assert.deepEqual(out2, ['abcde', 'fghij', 'kl']);
});

test('isSpeakable：纯标点/空白不可朗读', () => {
  assert.equal(isSpeakable('……'), false);
  assert.equal(isSpeakable('  ！？ '), false);
  assert.equal(isSpeakable(''), false);
  assert.equal(isSpeakable('好的！'), true);
  assert.equal(isSpeakable('ok'), true);
});

test('stripCQ 与 oneBotMessageToText', () => {
  assert.equal(stripCQ('你好[CQ:at,qq=123] 世界&#91;x&#93;'), '你好 世界[x]');
  assert.equal(stripCQ('[CQ:image,file=a.jpg]'), '');
  assert.equal(oneBotMessageToText('[CQ:at,qq=10001] 在吗'), '在吗');
  const t = oneBotMessageToText([{ type: 'at', data: { qq: '10001' } }, { type: 'text', data: { text: ' 在吗' } }]);
  assert.match(t, /@10001/);
  assert.match(t, /在吗/);
  assert.equal(oneBotMessageToText([{ type: 'image', data: {} }, { type: 'text', data: { text: '看图' } }]), '[图片]看图');
  assert.equal(oneBotMessageToText(null), '');
});