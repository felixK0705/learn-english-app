// emoji → 繪本風插圖（OpenMoji，CC BY-SA 4.0，描邊改為咖啡色）；沒有插圖時保留原字元
import { EMOJI } from './emoji-list.js';
const name = e => [...e].map(c => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).filter(c => c !== 'FE0F').join('-').toLowerCase();
export const emoSrc = e => { if (e && e.startsWith('icons/')) return e; const n = e && name(e); return n && EMOJI.has(n) ? `icons/e/${n}.svg` : null; };
export function emo(e, fallback = e) {
  const s = emoSrc(e);
  return s ? `<img class="emo" src="${s}" alt="" data-e="${fallback}" draggable="false" loading="lazy">` : (e || '');
}
// 單字插圖：優先用專屬圖，載入失敗退回 emoji
export const wordArt = w => (w.icon ? emo(w.icon, w.emoji) : emo(w.emoji || '💬'));
// 全部插圖檔（emoji 圖 + 搜尋資料裡的單字專屬圖）
export const allArt = search => [...[...EMOJI].map(n => `icons/e/${n}.svg`), ...new Set(search.map(r => r[2]).filter(s => s.startsWith('icons/')))];
// 圖片載入失敗時改顯示原本的 emoji（CSP 不允許寫在標籤上的 onerror，所以集中在這裡處理）
document.addEventListener('error', e => { const t = e.target; if (t instanceof HTMLImageElement && t.classList.contains('emo')) t.replaceWith(t.dataset.e || ''); }, true);
