// 共享工具：加载 JSON、歌词分词、例句高亮、生词卡片

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} (HTTP ${res.status})`);
  return res.json();
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// 把一行歌词按标注的生词切成片段。
// 返回 [{ text } | { surface, lemma, reading, meaning, word:true, lineText }]
function tokenizeLine(line, words) {
  const sorted = [...words].sort((a, b) => line.indexOf(a.surface) - line.indexOf(b.surface));
  const segments = [];
  let cursor = 0;
  for (const w of sorted) {
    const idx = line.indexOf(w.surface, cursor);
    if (idx === -1) {
      console.warn(`未在歌词中找到生词「${w.surface}」`, w);
      continue;
    }
    if (idx > cursor) segments.push({ text: line.slice(cursor, idx) });
    segments.push({ ...w, word: true, lineText: line });
    cursor = idx + w.surface.length;
  }
  if (cursor < line.length) segments.push({ text: line.slice(cursor) });
  return segments;
}

// 例句：把该词在整句里高亮
function highlightExample(line, surface) {
  const eLine = escapeHtml(line);
  const eSurface = escapeHtml(surface);
  const idx = eLine.indexOf(eSurface);
  if (idx === -1) return eLine;
  return eLine.slice(0, idx) + '<mark>' + eSurface + '</mark>' + eLine.slice(idx + eSurface.length);
}

// 生词卡片（单例，仅歌词页存在）
const wordCard = document.getElementById('word-card');

function showWordCard(word, anchorEl) {
  if (!wordCard) return;
  wordCard.innerHTML = `
    <div class="word-card-head">
      <ruby class="lemma">${escapeHtml(word.lemma)}<rt>${escapeHtml(word.reading)}</rt></ruby>
      ${word.pos ? `<span class="word-card-pos">${escapeHtml(word.pos)}</span>` : ''}
    </div>
    <div class="word-card-meaning">${escapeHtml(word.meaning)}</div>
    <div class="word-card-example">
      <div class="example-label">例句</div>
      <div class="example-line">${highlightExample(word.lineText, word.surface)}</div>
    </div>
  `;
  wordCard.hidden = false;

  const rect = anchorEl.getBoundingClientRect();
  const cardW = wordCard.offsetWidth;
  const cardH = wordCard.offsetHeight;
  let left = rect.left + rect.width / 2 - cardW / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - cardW - 8));
  let top = rect.bottom + 8;
  if (top + cardH > window.innerHeight - 8) {
    top = rect.top - cardH - 8;
  }
  wordCard.style.left = left + 'px';
  wordCard.style.top = top + 'px';
}

function hideWordCard() {
  if (wordCard) wordCard.hidden = true;
}

document.addEventListener('click', (e) => {
  if (wordCard && !wordCard.hidden && !wordCard.contains(e.target) && !e.target.closest('.word')) {
    hideWordCard();
  }
});

// ===== 专辑封面主题色 =====
function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  if (isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
}
function tint(hex, ratio) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  return rgbToHex(r + (255 - r) * ratio, g + (255 - g) * ratio, b + (255 - b) * ratio);
}
// 从封面提取主色（跳过灰/黑白/透明像素，取出现最多的颜色桶）
function extractCoverColor(img) {
  const size = 48;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  let data;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    data = ctx.getImageData(0, 0, size, size).data;
  } catch (e) { return null; }
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 128) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 24) continue;
    if (mx > 250 && mn > 250) continue;
    if (mx < 20) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }
  let best = null, cnt = 0;
  for (const [k, v] of buckets) if (v > cnt) { cnt = v; best = k; }
  if (best === null) return null;
  return rgbToHex((best >> 8) * 16 + 8, ((best >> 4) & 15) * 16 + 8, (best & 15) * 16 + 8);
}
// 太浅的颜色压暗，保证作为文字/按钮色可读
function darkenForReadability(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  let [r, g, b] = rgb;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum > 0.35) {
    const f = 0.35 / lum;
    r = r * f; g = g * f; b = b * f;
  }
  return rgbToHex(r, g, b);
}
// 把主题色应用到 CSS 变量
function applyCoverTheme(hex) {
  if (!hex) return;
  const accent = darkenForReadability(hex);
  const root = document.documentElement;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-soft', tint(accent, 0.88));
  root.style.setProperty('--bg', tint(accent, 0.965));
}
