// 情境圖：仿圖解字典的整張插畫
import { esc } from './util.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { person } from './characters.js';
import { emo, wordArt } from './emoji.js';

// 完整背景插畫 + 物件定位 + 引線標籤
// topic.scene = { w, h, bg, items: { en: { x, y, s?, box?:[x,y,w,h], lx, ly, la?:'c'|'l'|'r', line? } }, people: [[emoji,x,y,s,flip?]], bubbles: [{x,y,w,tail:'bl'|'br'|'tl'|'tr'}] }
// 座標單位為畫布像素；x,y 為物件底部中心；s 為 emoji 大小；box 表示物件畫在背景裡，只放可點範圍
export function buildScene(topic) {
  const S = topic.scene, W = S.w, H = S.h;
  const px = v => `${(v / W) * 100}%`, py = v => `${(v / H) * 100}%`, cq = v => `${(v / W) * 100}cqw`;
  const showKK = store.settings().showKK;
  const words = topic.words.map((w, i) => ({ ...w, i })).filter(w => S.items[w.en]);
  let lines = '', html = '';
  words.forEach((w, n) => {
    const it = S.items[w.en], no = n + 1;
    const box = it.box;
    // 物件本體（emoji 或背景中的熱區）
    if (box) html += `<button class="si si-box" data-i="${w.i}" style="left:${px(box[0])};top:${py(box[1])};width:${px(box[2])};height:${py(box[3])}" aria-label="${esc(w.en)} ${esc(w.zh)}"></button>`;
    else html += `<button class="si si-obj" data-i="${w.i}" style="left:${px(it.x)};top:${py(it.y)};font-size:${cq(it.s || 64)};--d:${n * 18}ms${it.r ? `;rotate:${it.r}deg` : ''}${it.flip ? ';scale:-1 1' : ''}" aria-label="${esc(w.en)} ${esc(w.zh)}">${wordArt(w)}</button>`;
    // 標籤
    const la = it.la || 'c';
    html += `<button class="si si-tag la-${la}" data-i="${w.i}" style="left:${px(it.lx)};top:${py(it.ly)}" aria-label="${esc(w.en)}">
      <span class="si-label"><b class="si-no">${no}</b><span class="si-en">${esc(w.en)}</span></span>
      ${showKK && w.kk ? `<span class="si-kk">[${esc(w.kk)}]</span>` : ''}<span class="si-zh">${esc(w.zh.split(/[；;]/)[0])}</span></button>`;
    if (it.line) {
      const [x2, y2] = it.line === true ? (box ? [box[0] + box[2] / 2, box[1] + box[3] / 2] : [it.x, it.y - (it.s || 64) * 0.5]) : it.line;
      lines += `<line x1="${it.lx}" y1="${it.ly + 4}" x2="${x2}" y2="${y2}"/><circle cx="${x2}" cy="${y2}" r="5"/>`;
    }
  });
  // people：emoji 陣列 [emoji,x,y,s,flip]，或繪本人物 { p:{…}, x, y, h, flip }（y 為腳底）
  const people = (S.people || []).map(e => Array.isArray(e)
    ? `<span class="sp-p" style="left:${px(e[1])};top:${py(e[2])};font-size:${cq(e[3])}${e[4] ? ';scale:-1 1' : ''}" aria-hidden="true">${emo(e[0])}</span>`
    : `<span class="sp-p pp-wrap" style="left:${px(e.x)};top:${py(e.y)};width:${cq(e.h * 200 / 320)};height:${cq(e.h)}${e.flip ? ';scale:-1 1' : ''}${e.z ? `;z-index:${e.z}` : ''}" aria-hidden="true">${person(e.p)}</span>`).join('');
  const bubbles = (S.bubbles || []).map((b, k) => {
    const s = topic.sentences[k]; if (!s) return '';
    return `<button class="sb ill t-${b.tail || 'bl'}" data-say="${esc(s.en)}" style="left:${px(b.x)};top:${py(b.y)};width:${px(b.w || 330)}">
      <span class="sb-en">${esc(s.en)}</span><span class="sb-zh">${esc(s.zh)}</span>${icon('volume-2', 'sb-ic')}</button>`;
  }).join('');
  const out = `<div class="scene-wrap"><div class="scene ill-scroll">
    <div class="scene-canvas ill" style="aspect-ratio:${W}/${H}">
      <img class="ill-bg" src="${S.bg}" alt="" draggable="false">
      <svg class="ill-lines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      <div class="ill-title"><div class="ill-title-in"><h2>${esc(topic.title)}</h2><p>${esc(topic.zh)}</p>
        <button class="sc-find" data-act="find">${icon('scan-search')}找找看</button></div></div>
      ${people}${html}${bubbles}
    </div></div><div class="scene-fade" aria-hidden="true"></div></div>`;
  return { html: out, items: words };
}
