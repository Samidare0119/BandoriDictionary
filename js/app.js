// 共享工具：加载 JSON、歌词分词、例句高亮、生词卡片

async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} (HTTP ${res.status})`);
  return res.json();
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// 按专辑封面路径解析生词高亮主题色（允许单曲字段 highlight 作为可选覆写）
function resolveSongHighlight(song, covers) {
  const coverEntry = song && song.cover && covers && covers[song.cover];
  return (song && song.highlight) || (coverEntry && coverEntry.highlight) || null;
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
    ${word.origin ? `<div class="word-card-origin">词源：${escapeHtml(word.origin)}</div>` : ''}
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
