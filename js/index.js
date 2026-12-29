(async function () {
  const listEl = document.getElementById('song-list');
  const barEl = document.getElementById('index-bar');
  const filtersEl = document.getElementById('band-filters');
  const statsEl = document.getElementById('index-stats');

  const JP_RE = /[\u3040-\u30ff\u4e00-\u9faf]/;
  const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
  const safeHex = (v) => (typeof v === 'string' && HEX_RE.test(v.trim()) ? v.trim() : '');

  function matchWordsInText(text, allWords) {
    const seen = new Set();
    const hits = [];
    for (const w of allWords || []) {
      if (!w.surface || seen.has(w.surface)) continue;
      const idx = text.indexOf(w.surface);
      if (idx === -1) continue;
      seen.add(w.surface);
      hits.push({ w, idx, len: w.surface.length });
    }
    hits.sort((a, b) => a.idx - b.idx || b.len - a.len);
    const chosen = [];
    let cursor = 0;
    for (const h of hits) {
      if (h.idx < cursor) continue;
      chosen.push(h.w);
      cursor = h.idx + h.len;
    }
    return chosen;
  }

  function pickExcerpt(meta, detail) {
    if (meta.excerpt) {
      return { text: meta.excerpt, words: matchWordsInText(meta.excerpt, detail && detail.words) };
    }
    const lines = (detail && detail.lines) || [];
    const wordsByLine = new Map();
    for (const w of (detail && detail.words) || []) {
      if (!wordsByLine.has(w.line)) wordsByLine.set(w.line, []);
      wordsByLine.get(w.line).push(w);
    }

    const candidates = [];
    for (let i = 0; i < lines.length; i++) {
      const text = (lines[i] || '').trim();
      if (!text || !JP_RE.test(text)) continue;
      const lineWords = wordsByLine.get(i) || [];
      const isParen = /^[（(]/.test(text);
      candidates.push({ text, words: lineWords, isParen });
    }
    if (!candidates.length) return null;

    return (
      candidates.find(c => !c.isParen && c.words.length >= 2 && c.text.length >= 10) ||
      candidates.find(c => !c.isParen && c.words.length >= 1 && c.text.length >= 10) ||
      candidates.find(c => c.words.length >= 1) ||
      candidates.find(c => !c.isParen) ||
      candidates[0]
    );
  }

  function renderExcerptHtml(excerpt) {
    if (!excerpt || !excerpt.text) return '';
    if (!excerpt.words.length) return escapeHtml(excerpt.text);
    const segs = tokenizeLine(excerpt.text, excerpt.words);
    return segs.map(seg =>
      seg.word
        ? `<span class="album-excerpt-word">${escapeHtml(seg.surface)}</span>`
        : escapeHtml(seg.text)
    ).join('');
  }

  let enriched = [];
  let covers = {};
  try {
    const data = await fetchJSON('data/songs.json');
    covers = data.covers || {};
    const songs = data.songs || [];
    if (!songs.length) {
      listEl.innerHTML = '<p class="empty">还没有歌曲，去 data/songs/ 下添加吧。</p>';
      return;
    }

    enriched = await Promise.all(songs.map(async (s) => {
      let detail = null;
      try {
        detail = await fetchJSON('data/songs/' + encodeURIComponent(s.id) + '.json');
      } catch (_) {}
      const lemmas = new Set(((detail && detail.words) || []).map(w => w.lemma));
      return {
        ...s,
        highlight: resolveSongHighlight(s, covers),
        wordCount: lemmas.size,
        lemmas,
        excerpt: pickExcerpt(s, detail),
      };
    }));
  } catch (err) {
    listEl.innerHTML = '<p class="error">加载歌曲列表失败：' + escapeHtml(err.message) + '</p>';
    return;
  }

  const bands = [...new Set(enriched.map(s => s.band).filter(Boolean))];
  let activeBand = 'ALL';

  function countUniqueWords(list) {
    const all = new Set();
    for (const s of list) {
      for (const l of s.lemmas) all.add(l);
    }
    return all.size;
  }

  function renderFilters() {
    barEl.hidden = false;
    const options = [{ key: 'ALL', label: '全部' }, ...bands.map(b => ({ key: b, label: b }))];
    filtersEl.innerHTML = options.map(o => `
      <button type="button"
        class="band-filter${activeBand === o.key ? ' is-active' : ''}"
        data-band="${escapeHtml(o.key)}"
        aria-pressed="${activeBand === o.key ? 'true' : 'false'}">
        ${escapeHtml(o.label)}
      </button>
    `).join('');
  }

  function renderGrid() {
    const visible = activeBand === 'ALL'
      ? enriched
      : enriched.filter(s => s.band === activeBand);
    const wordTotal = countUniqueWords(visible);

    statsEl.textContent = activeBand === 'ALL'
      ? `${visible.length} 首曲目 · ${wordTotal} 个生词`
      : `${activeBand} · ${visible.length} 首 · ${wordTotal} 个生词`;

    listEl.innerHTML = visible.map(s => {
      const h = s.highlight || {};
      const vars = [
        safeHex(h.color) ? `--song-color:${safeHex(h.color)}` : '',
        safeHex(h.underline) ? `--song-underline:${safeHex(h.underline)}` : '',
        safeHex(h.soft) ? `--song-soft:${safeHex(h.soft)}` : '',
      ].filter(Boolean).join(';');
      const styleAttr = vars ? ` style="${vars}"` : '';

      const ph = `<span class="cover-ph">${escapeHtml((s.title || '♪').trim().charAt(0))}</span>`;
      const img = s.cover ? `<img src="${escapeHtml(s.cover)}" alt="${escapeHtml(s.title)} 专辑封面" loading="lazy" onerror="this.remove()">` : '';
      const excerptHtml = renderExcerptHtml(s.excerpt);

      return `
        <a class="album-card" href="song.html?id=${encodeURIComponent(s.id)}"${styleAttr}>
          <div class="album-cover-wrap">${ph}${img}</div>
          <div class="album-body">
            <div class="album-meta">
              ${s.band ? `<span class="album-band">${escapeHtml(s.band)}</span>` : '<span></span>'}
              <span class="album-count">${s.wordCount} 词</span>
            </div>
            <div class="album-title">${escapeHtml(s.title)}</div>
            ${s.reading ? `<div class="album-reading">${escapeHtml(s.reading)}</div>` : ''}
            ${excerptHtml ? `<p class="album-excerpt">${excerptHtml}</p>` : ''}
          </div>
        </a>
      `;
    }).join('');
  }

  filtersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.band-filter');
    if (!btn) return;
    activeBand = btn.dataset.band;
    renderFilters();
    renderGrid();
  });

  renderFilters();
  renderGrid();
})();
