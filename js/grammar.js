(async function () {
  const listEl = document.getElementById('grammar-list');
  const searchEl = document.getElementById('grammar-search');
  const songsEl = document.getElementById('grammar-songs');
  const countEl = document.getElementById('grammar-count');

  let allEntries = [];
  let allSongs = [];
  let songsMeta = [];

  try {
    const idx = await fetchJSON('data/songs.json');
    const covers = idx.covers || {};
    const metas = idx.songs || [];
    const loaded = await Promise.all(
      metas.map(async s => {
        const song = await fetchJSON('data/songs/' + encodeURIComponent(s.id) + '.json');
        return { meta: s, song };
      })
    );

    for (const { meta: s, song } of loaded) {
      allSongs.push({
        ...song,
        id: s.id,
        title: song.title || s.title,
        band: song.band || s.band || '',
      });
      const items = song.grammar || [];
      if (!items.length) continue;
      const highlight = resolveSongHighlight(s, covers);
      songsMeta.push({ id: s.id, title: song.title || s.title, count: items.length });
      for (const g of items) {
        allEntries.push({
          ...g,
          songId: s.id,
          songTitle: song.title || s.title,
          band: song.band || s.band || '',
          lineText: (song.lines || [])[g.line] || '',
          lineCn: (song.translations || [])[g.line] || '',
          highlight,
        });
      }
    }

    for (const entry of allEntries) {
      entry.relatedExamples = findCrossSongGrammarExamples(entry, entry.songId, allSongs, 5);
    }
  } catch (err) {
    listEl.innerHTML = '<p class="error">加载语法本失败：' + escapeHtml(err.message) + '</p>';
    return;
  }

  if (!allEntries.length) {
    listEl.innerHTML = '<p class="empty">还没有收录语法点。</p>';
    return;
  }

  let activeSong = 'ALL';

  function renderSongPills() {
    const opts = [
      { id: 'ALL', label: `全部 (${allEntries.length})` },
      ...songsMeta.map(s => ({ id: s.id, label: `${s.title} (${s.count})` })),
    ];
    songsEl.innerHTML = opts.map(o => `
      <button type="button"
        class="picker-band-pill${activeSong === o.id ? ' is-active' : ''}"
        data-id="${escapeHtml(o.id)}"
        aria-pressed="${activeSong === o.id ? 'true' : 'false'}">
        ${escapeHtml(o.label)}
      </button>`).join('');
  }

  function renderList() {
    const q = (searchEl.value || '').trim().toLowerCase();
    const filtered = allEntries.filter(g => {
      if (activeSong !== 'ALL' && g.songId !== activeSong) return false;
      if (!q) return true;
      return (g.pattern || '').toLowerCase().includes(q)
        || (g.meaning || '').toLowerCase().includes(q)
        || (g.formation || '').toLowerCase().includes(q)
        || (g.explanation || '').toLowerCase().includes(q)
        || (g.surface || '').toLowerCase().includes(q)
        || (g.lineText || '').toLowerCase().includes(q)
        || (g.relatedExamples || []).some(r =>
          (r.lineText || '').toLowerCase().includes(q)
          || (r.songTitle || '').toLowerCase().includes(q)
        );
    });

    countEl.textContent = `共 ${filtered.length} 个语法点`;
    if (!filtered.length) {
      listEl.innerHTML = '<p class="empty">没有匹配的语法点。</p>';
      return;
    }

    listEl.innerHTML = filtered.map(g => {
      const h = g.highlight || {};
      const styleVars = [
        h.color ? `--word-color:${h.color}` : '',
        h.underline ? `--word-underline:${h.underline}` : '',
        h.soft ? `--word-soft:${h.soft}` : '',
        h.mark ? `--mark:${h.mark}` : '',
      ].filter(Boolean).join(';');
      const styleAttr = styleVars ? ` style="${styleVars}"` : '';

      return `
        <article class="grammar-card"${styleAttr}>
          <div class="grammar-card-head">
            <h2 class="grammar-card-pattern">${escapeHtml(g.pattern)}</h2>
            <a class="grammar-song-link" href="song.html?id=${encodeURIComponent(g.songId)}">《${escapeHtml(g.songTitle)}》</a>
          </div>
          <div class="grammar-card-meaning">${escapeHtml(g.meaning)}</div>
          <div class="grammar-section">
            <div class="grammar-section-label">接续</div>
            <div class="grammar-formation">${escapeHtml(g.formation)}</div>
          </div>
          <div class="grammar-section">
            <div class="grammar-section-label">语法说明</div>
            <div class="grammar-explanation">${escapeHtml(g.explanation)}</div>
          </div>
          ${g.lineText ? `
            <div class="grammar-section">
              <div class="grammar-section-label">歌词原句</div>
              <div class="example-line">${highlightExample(g.lineText, g.surface)}</div>
              ${g.lineCn ? `<div class="grammar-ex-cn">${escapeHtml(g.lineCn)}</div>` : ''}
            </div>
          ` : ''}
          ${renderRelatedGrammarHtml(g.relatedExamples)}
        </article>`;
    }).join('');
  }

  songsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.picker-band-pill');
    if (!btn) return;
    activeSong = btn.dataset.id;
    renderSongPills();
    renderList();
  });
  searchEl.addEventListener('input', renderList);

  renderSongPills();
  renderList();
})();
