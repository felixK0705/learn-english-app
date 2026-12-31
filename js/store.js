// 學習進度與設定，存在 localStorage
const KEY = 'ele:v1';
const DAY = 86400000;
const INTERVALS = [0, 1, 2, 4, 7, 15, 30]; // Leitner 複習間隔（天）

const defaults = () => ({
  settings: { rate: 0.9, accent: 'en-US', voice: '', engine: 'auto', showKK: true, showZh: true, goal: 20 },
  fav: {},        // key -> true
  srs: {},        // key -> { box, due }
  seen: {},       // key -> 第一次看到的時間
  quiz: {},       // topicId -> { best, plays }
  days: {},       // 'YYYY-MM-DD' -> 當天學習次數
  xp: 0,
});

// 匯入檔與 localStorage 都不可信：只留下認得的欄位，型別或範圍不對的一律丟掉
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const int = (v, min, max) => num(v, min, max) && Number.isInteger(v);
const pick = (v, ok, fallback) => (ok(v) ? v : fallback);
const MAX_TIME = 8.64e15;
function entries(o, okKey, clean) {
  const out = {};
  if (isObj(o)) for (const [k, v] of Object.entries(o)) {
    if (k === '__proto__' || !okKey(k)) continue;
    const c = clean(v);
    if (c !== undefined) out[k] = c;
  }
  return out;
}
const isWordKey = k => k.length <= 200 && k.includes('|');
const isTopicId = k => typeof k === 'string' && /^[a-z0-9-]{1,60}$/.test(k);
export function sanitize(raw) {
  const d = defaults(), r = isObj(raw) ? raw : {}, s = isObj(r.settings) ? r.settings : {};
  const bool = v => typeof v === 'boolean';
  const out = {
    settings: {
      rate: pick(s.rate, v => num(v, 0.5, 1.3), d.settings.rate),
      accent: pick(s.accent, v => ['en-US', 'en-GB', 'en-AU'].includes(v), d.settings.accent),
      voice: pick(s.voice, v => typeof v === 'string' && v.length <= 300, d.settings.voice),
      engine: pick(s.engine, v => ['auto', 'device', 'online'].includes(v), d.settings.engine),
      showKK: pick(s.showKK, bool, d.settings.showKK),
      showZh: pick(s.showZh, bool, d.settings.showZh),
      goal: pick(s.goal, v => int(v, 1, 500), d.settings.goal),
    },
    fav: entries(r.fav, isWordKey, v => (v ? true : undefined)),
    srs: entries(r.srs, isWordKey, v => (isObj(v) && int(v.box, 0, INTERVALS.length - 1) && num(v.due, 0, MAX_TIME) ? { box: v.box, due: v.due } : undefined)),
    seen: entries(r.seen, isWordKey, v => (num(v, 0, MAX_TIME) ? v : undefined)),
    quiz: entries(r.quiz, isTopicId, v => (isObj(v) && num(v.best, 0, 100) && int(v.plays, 0, 1e9) ? { best: v.best, plays: v.plays } : undefined)),
    days: entries(r.days, k => /^\d{4}-\d{2}-\d{2}$/.test(k), v => (int(v, 0, 1e9) ? v : undefined)),
    xp: pick(r.xp, v => int(v, 0, 1e12), 0),
  };
  if (isTopicId(r.last)) out.last = r.last;
  return out;
}

let state = defaults(), raw; // raw：本分頁最後一次讀寫的原始字串
// 別的分頁存過檔就重新讀取。每次修改前都要先呼叫，否則會用舊資料蓋掉別人的紀錄
function sync() {
  try {
    const now = localStorage.getItem(KEY);
    if (now !== raw) { raw = now; state = sanitize(JSON.parse(now || '{}')); }
  } catch {}
}
sync();
addEventListener('storage', sync);

const save = () => { try { const s = JSON.stringify(state); localStorage.setItem(KEY, s); raw = s; } catch {} };
const today = () => new Date().toLocaleDateString('sv-SE');

export const keyOf = (topicId, en) => `${topicId}|${en}`;
export const store = {
  get state() { return state; },
  settings: () => state.settings,
  setSetting(k, v) { sync(); state.settings[k] = v; save(); },

  isFav: k => !!state.fav[k],
  // 取消收藏會一併移出複習清單（之後測驗答錯會再加入）
  toggleFav(k) {
    sync();
    if (state.fav[k]) { delete state.fav[k]; delete state.srs[k]; }
    else { state.fav[k] = true; if (!state.srs[k]) state.srs[k] = { box: 0, due: Date.now() }; }
    save(); return !!state.fav[k];
  },

  markSeen(k) {
    sync();
    if (!state.seen[k]) { state.seen[k] = Date.now(); this.activity(1); save(); }
  },
  seenCount(prefix) {
    return prefix ? Object.keys(state.seen).filter(k => k.startsWith(prefix + '|')).length : Object.keys(state.seen).length;
  },

  // 測驗/複習結果：答對升級、答錯回到第 0 盒並排入複習
  grade(k, correct) {
    sync();
    if (correct && !(state.srs[k]?.due <= Date.now())) return; // 不在清單，或還沒到期：答對不升級
    const s = state.srs[k] || { box: 0, due: Date.now() };
    s.box = correct ? Math.min(s.box + 1, INTERVALS.length - 1) : 0;
    s.due = Date.now() + INTERVALS[s.box] * DAY;
    state.srs[k] = s; save();
  },
  dueKeys() { const now = Date.now(); return Object.keys(state.srs).filter(k => state.srs[k].due <= now); },
  reviewKeys: () => Object.keys(state.srs),
  mastered: () => Object.values(state.srs).filter(s => s.box >= 4).length,

  recordQuiz(topicId, score) {
    sync();
    const q = state.quiz[topicId] || { best: 0, plays: 0 };
    q.best = Math.max(q.best, score); q.plays++;
    state.quiz[topicId] = q; save();
  },

  setLast(id) { sync(); state.last = id; save(); },
  activity(n = 1) { sync(); const d = today(); state.days[d] = (state.days[d] || 0) + n; state.xp += n; save(); },
  streak() {
    let n = 0; const d = new Date();
    if (!state.days[today()]) d.setDate(d.getDate() - 1);
    while (state.days[d.toLocaleDateString('sv-SE')]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  },
  todayCount: () => state.days[today()] || 0,

  export: () => JSON.stringify(state),
  import(json) {
    const raw = JSON.parse(json);
    if (!isObj(raw) || !Object.keys(defaults()).some(k => isObj(raw[k]))) throw new Error('不是學習紀錄檔');
    state = sanitize(raw); save();
  },
  reset() { state = defaults(); save(); },
};
