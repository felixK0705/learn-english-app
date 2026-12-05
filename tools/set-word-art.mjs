// 修正單字插圖
//   node tools/set-word-art.mjs <topicId> "<en>" emoji <emoji字元>   換成另一個 emoji（會轉成 OpenMoji 插圖）
//   node tools/set-word-art.mjs <topicId> "<en>" om <HEXCODE>        使用 OpenMoji（含 extras，例如 E0C3）的指定圖
//   node tools/set-word-art.mjs <topicId> "<en>" svg                  使用已手繪好的 icons/w/<topicId>/<slug>.svg
// 需先把 openmoji 解壓到 /tmp/om（npm pack openmoji && tar xzf）
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [topic, en, mode, val] = process.argv.slice(2);
const OM = '/tmp/om/package/color/svg';
const f = path.join(root, 'data', 'topics', topic + '.json');
const t = JSON.parse(fs.readFileSync(f, 'utf8'));
const w = t.words.find(x => x.en === en);
if (!w) { console.error(`找不到單字 "${en}"`); process.exit(1); }
const slug = en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rel = `icons/w/${topic}/${slug}.svg`;
const out = path.join(root, rel);
const recolor = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s*id="[^"]*"/g, '').replace(/#000000|#000\b/gi, '#6b4a36').replace(/\n\s*/g, '');
if (mode === 'emoji') {
  const hex = [...val].map(c => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const hit = [hex.join('-'), hex.filter(c => c !== 'FE0F').join('-')].find(h => fs.existsSync(path.join(OM, h + '.svg')));
  if (!hit) { console.error('OpenMoji 沒有這個 emoji：' + val); process.exit(1); }
  w.emoji = val; delete w.icon;
  const name = hit.toLowerCase().replace(/-fe0f/g, '');
  const dst = path.join(root, 'icons', 'e', hit.split('-').filter(c => c !== 'FE0F').join('-').toLowerCase() + '.svg');
  if (!fs.existsSync(dst)) fs.writeFileSync(dst, recolor(fs.readFileSync(path.join(OM, hit + '.svg'), 'utf8')));
} else if (mode === 'om') {
  const src = path.join(OM, val.toUpperCase() + '.svg');
  if (!fs.existsSync(src)) { console.error('OpenMoji 沒有 ' + val); process.exit(1); }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, recolor(fs.readFileSync(src, 'utf8')));
  w.icon = rel;
} else if (mode === 'svg') {
  if (!fs.existsSync(out)) { console.error('請先畫好 ' + rel); process.exit(1); }
  w.icon = rel;
} else { console.error('mode 必須是 emoji / om / svg'); process.exit(1); }
fs.writeFileSync(f, JSON.stringify(t, null, 2) + '\n');
console.log(`${topic} / ${en} → ${w.icon || w.emoji}`);
