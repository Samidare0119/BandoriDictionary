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

// 按东京音调核拆分假名拍（mora）并渲染声调图
function splitMorae(reading) {
  const small = new Set('ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ'.split(''));
  const morae = [];
  for (const ch of (reading || '')) {
    if (small.has(ch) && morae.length) {
      morae[morae.length - 1] += ch;
    } else {
      morae.push(ch);
    }
  }
  return morae;
}

function renderPitchAccent(reading, accent) {
  if (accent === undefined || accent === null || accent === '') return '';
  const n = Number(accent);
  if (!Number.isInteger(n) || n < 0) return '';
  const morae = splitMorae(reading);
  if (!morae.length) return '';

  const len = morae.length;
  const levels = morae.map((_, idx) => {
    const pos = idx + 1;
    if (n === 0) return pos === 1 ? 'L' : 'H';
    if (n === 1) return pos === 1 ? 'H' : 'L';
    return pos >= 2 && pos <= n ? 'H' : 'L';
  });

  const moraeHtml = morae.map((m, idx) => {
    const pos = idx + 1;
    const isHigh = levels[idx] === 'H';
    const isDrop = n > 0 && pos === n;
    return `<span class="pitch-mora ${isHigh ? 'is-high' : 'is-low'}${isDrop ? ' is-drop' : ''}">${escapeHtml(m)}</span>`;
  }).join('');

  // 尾高型 (n === len) 或 平板型 (n === 0) 提示后续助词高低
  const tailClass = n === 0 ? 'is-high' : 'is-low';
  const tailHtml = `<span class="pitch-mora pitch-particle ${tailClass}" aria-hidden="true"></span>`;

  return `<span class="pitch-accent" title="东京音调 [${n}]"><span class="pitch-num">[${n}]</span><span class="pitch-morae">${moraeHtml}${tailHtml}</span></span>`;
}

// 解析 {漢字|かんじ} 注音标记为原文和区间表
function parseRubyLine(rubyLine) {
  const rubies = [];
  let plainText = '';
  let i = 0;
  while (i < rubyLine.length) {
    if (rubyLine[i] === '{') {
      const barIdx = rubyLine.indexOf('|', i + 1);
      const closeIdx = barIdx !== -1 ? rubyLine.indexOf('}', barIdx + 1) : -1;
      if (barIdx !== -1 && closeIdx !== -1) {
        const base = rubyLine.slice(i + 1, barIdx);
        const rt = rubyLine.slice(barIdx + 1, closeIdx);
        const start = plainText.length;
        plainText += base;
        rubies.push({ start, end: plainText.length, rt });
        i = closeIdx + 1;
        continue;
      }
    }
    plainText += rubyLine[i];
    i++;
  }
  return { plainText, rubies };
}

// 将原文 [sliceStart, sliceEnd) 区间按 rubies 渲染为带 <ruby> 的 HTML
function renderSliceWithRuby(plainText, sliceStart, sliceEnd, rubies) {
  if (!rubies || !rubies.length) {
    return escapeHtml(plainText.slice(sliceStart, sliceEnd));
  }
  let out = '';
  let cursor = sliceStart;
  for (const r of rubies) {
    if (r.end <= sliceStart) continue;
    if (r.start >= sliceEnd) break;
    if (r.start > cursor) {
      out += escapeHtml(plainText.slice(cursor, r.start));
    }
    const segStart = Math.max(cursor, r.start);
    const segEnd = Math.min(sliceEnd, r.end);
    if (segStart < segEnd) {
      if (r.start >= sliceStart && r.end <= sliceEnd) {
        out += `<ruby>${escapeHtml(plainText.slice(segStart, segEnd))}<rt>${escapeHtml(r.rt)}</rt></ruby>`;
      } else {
        out += escapeHtml(plainText.slice(segStart, segEnd));
      }
      cursor = segEnd;
    }
  }
  if (cursor < sliceEnd) {
    out += escapeHtml(plainText.slice(cursor, sliceEnd));
  }
  return out;
}

// 把一行歌词按标注的生词切成片段。
// 返回 [{ text, start, end } | { surface, lemma, reading, meaning, word:true, lineText, start, end }]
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
    if (idx > cursor) segments.push({ text: line.slice(cursor, idx), start: cursor, end: idx });
    const end = idx + w.surface.length;
    segments.push({ ...w, word: true, lineText: line, start: idx, end });
    cursor = end;
  }
  if (cursor < line.length) segments.push({ text: line.slice(cursor), start: cursor, end: line.length });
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

// 从其他歌曲中适当提取相同语法例句：每首歌最多 1 句，最多 maxSongs（默认 5）首歌
function findCrossSongGrammarExamples(grammar, currentSongId, allSongs, maxSongs = 5) {
  if (!grammar || !Array.isArray(allSongs) || !allSongs.length || maxSongs <= 0) return [];
  const songMap = new Map();
  for (const s of allSongs) {
    if (s && s.id) songMap.set(s.id, s);
  }

  const results = [];
  const usedSongIds = new Set([currentSongId]);

  const pushMatch = (song, lineIdx, surface) => {
    if (!song || !song.id || usedSongIds.has(song.id) || results.length >= maxSongs) return false;
    const lineText = (song.lines || [])[lineIdx] || '';
    if (!lineText.trim() || !surface || !lineText.includes(surface)) return false;
    usedSongIds.add(song.id);
    results.push({
      songId: song.id,
      songTitle: song.title || song.id,
      line: lineIdx,
      lineText,
      lineCn: (song.translations || [])[lineIdx] || '',
      surface,
    });
    return true;
  };

  // 1. 优先采用人工精选的跨曲例句（related）
  if (Array.isArray(grammar.related)) {
    for (const rel of grammar.related) {
      if (results.length >= maxSongs) break;
      if (!rel || !rel.songId) continue;
      const target = songMap.get(rel.songId);
      pushMatch(target, rel.line, rel.surface);
    }
  }

  // 2. 收集其他歌曲中已标注相同 pattern 的语法条目
  const normPattern = (grammar.pattern || '').trim();
  if (normPattern && results.length < maxSongs) {
    for (const song of allSongs) {
      if (results.length >= maxSongs) break;
      if (!song || usedSongIds.has(song.id)) continue;
      const hit = (song.grammar || []).find(og => (og.pattern || '').trim() === normPattern);
      if (hit) pushMatch(song, hit.line, hit.surface);
    }
  }

  // 3. 若语法条目配置了 match 正则，则自动扫描其余歌曲歌词提取合适例句
  const rawPatterns = Array.isArray(grammar.match)
    ? grammar.match
    : (typeof grammar.match === 'string' && grammar.match ? [grammar.match] : []);
  const regexes = [];
  for (const pat of rawPatterns) {
    try { regexes.push(new RegExp(pat)); } catch (_) {}
  }

  if (regexes.length && results.length < maxSongs) {
    for (const song of allSongs) {
      if (results.length >= maxSongs) break;
      if (!song || usedSongIds.has(song.id)) continue;
      const lines = song.lines || [];
      let fallback = null;
      let chosen = null;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line || !line.trim()) continue;
        let matchedSurface = null;
        for (const re of regexes) {
          const m = re.exec(line);
          if (m) {
            matchedSurface = m.slice(1).find(Boolean) || m[0];
            break;
          }
        }
        if (!matchedSurface) continue;
        const candidate = { line: i, surface: matchedSurface };
        // 优先选择不含括号伴唱标记的干净句子
        if (!/^[（(]/.test(line.trim())) {
          chosen = candidate;
          break;
        }
        if (!fallback) fallback = candidate;
      }
      const picked = chosen || fallback;
      if (picked) pushMatch(song, picked.line, picked.surface);
    }
  }

  return results;
}

// 渲染「其他歌曲例句」区块（供歌词页语法弹窗与语法本复用）
function renderRelatedGrammarHtml(relatedList) {
  if (!Array.isArray(relatedList) || !relatedList.length) return '';
  return `
    <div class="grammar-section">
      <div class="grammar-section-label">其他歌曲例句</div>
      <div class="grammar-related-list">
        ${relatedList.map(r => `
          <div class="grammar-related-item">
            <div class="example-line">${highlightExample(r.lineText, r.surface)}</div>
            ${r.lineCn ? `<div class="grammar-ex-cn">${escapeHtml(r.lineCn)}</div>` : ''}
            <div class="grammar-related-meta">
              <a class="grammar-related-link" href="song.html?id=${encodeURIComponent(r.songId)}">《${escapeHtml(r.songTitle)}》</a>
            </div>
          </div>
        `).join('')}
      </div>
    </div>`;
}

// 生词卡片（单例，仅歌词页存在）
const wordCard = document.getElementById('word-card');

function showWordCard(word, anchorEl) {
  if (!wordCard) return;
  const pitchHtml = renderPitchAccent(word.reading, word.accent);
  wordCard.innerHTML = `
    <div class="word-card-head">
      <ruby class="lemma">${escapeHtml(word.lemma)}<rt>${escapeHtml(word.reading)}</rt></ruby>
      ${word.pos ? `<span class="word-card-pos">${escapeHtml(word.pos)}</span>` : ''}
    </div>
    ${pitchHtml ? `<div class="word-card-pitch">${pitchHtml}</div>` : ''}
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
