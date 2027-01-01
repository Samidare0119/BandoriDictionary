(async function () {
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const lyricsEl = document.getElementById('lyrics');
  const titleEl = document.getElementById('song-title');
  const metaEl = document.getElementById('song-meta');
  const toggleEl = document.getElementById('toggle-translation');

  if (!id) {
    lyricsEl.innerHTML = '<p class="error">缺少歌曲 id，请从列表进入。</p>';
    return;
  }

  let song;
  try {
    song = await fetchJSON('data/songs/' + encodeURIComponent(id) + '.json');
  } catch (err) {
    lyricsEl.innerHTML = '<p class="error">加载歌词失败：' + escapeHtml(err.message) + '</p>';
    return;
  }

  document.title = song.title + ' · Bandori 日语课';
  titleEl.textContent = song.title;
  metaEl.textContent = [song.band, song.reading].filter(Boolean).join(' · ');

  // 用专辑封面作为虚化背景，并按封面图片应用生词高亮主题色（不阻塞歌词渲染）
  const songsIndexPromise = fetchJSON('data/songs.json').catch(() => null);
  songsIndexPromise.then(idx => {
    if (!idx) return;
    const meta = (idx.songs || []).find(s => s.id === id);
    if (!meta) return;
    if (meta.cover) {
      const coverBgImg = document.getElementById('cover-bg-img');
      if (coverBgImg) coverBgImg.style.backgroundImage = `url("${meta.cover}")`;
    }
    const highlight = resolveSongHighlight(meta, idx.covers);
    if (highlight) {
      const root = document.documentElement.style;
      if (highlight.color) root.setProperty('--word-color', highlight.color);
      if (highlight.underline) root.setProperty('--word-underline', highlight.underline);
      if (highlight.soft) root.setProperty('--word-soft', highlight.soft);
      if (highlight.mark) root.setProperty('--mark', highlight.mark);
    }
  });

  // 按需加载其他歌曲数据（仅打开语法弹窗时触发并缓存，不影响初始歌词加载）
  let allSongsCache = null;
  let allSongsPromise = null;
  function loadAllSongs() {
    if (allSongsCache) return Promise.resolve(allSongsCache);
    if (!allSongsPromise) {
      allSongsPromise = songsIndexPromise.then(async idx => {
        const list = (idx && idx.songs) || [];
        const loaded = await Promise.all(list.map(async s => {
          if (s.id === id) return { ...song, id: s.id, title: song.title || s.title };
          try {
            const data = await fetchJSON('data/songs/' + encodeURIComponent(s.id) + '.json');
            return { ...data, id: s.id, title: data.title || s.title };
          } catch (_) {
            return null;
          }
        }));
        allSongsCache = loaded.filter(Boolean);
        return allSongsCache;
      });
    }
    return allSongsPromise;
  }

  const toggleRubyEl = document.getElementById('toggle-ruby');
  const toggleGrammarEl = document.getElementById('toggle-grammar');
  const grammarModal = document.getElementById('grammar-modal');
  const grammarBackdrop = document.getElementById('grammar-backdrop');
  const grammarCloseBtn = document.getElementById('grammar-close');
  const grammarTitleEl = document.getElementById('grammar-modal-title');
  const grammarBodyEl = document.getElementById('grammar-modal-body');

  const wordsByLine = new Map();
  const grammarByLine = new Map();
  const lines = song.lines || [];
  const rubyLines = song.rubyLines || [];
  const translations = song.translations || [];

  function renderLyrics() {
    wordsByLine.clear();
    for (const w of (song.words || [])) {
      if (!wordsByLine.has(w.line)) wordsByLine.set(w.line, []);
      wordsByLine.get(w.line).push(w);
    }

    grammarByLine.clear();
    for (const g of (song.grammar || [])) {
      if (!grammarByLine.has(g.line)) grammarByLine.set(g.line, []);
      grammarByLine.get(g.line).push(g);
    }

    lyricsEl.innerHTML = lines.map((line, i) => {
      if (line.trim() === '') return '<div class="lyric-line spacer"></div>';
      const parsed = rubyLines[i] ? parseRubyLine(rubyLines[i]) : null;
      const rubies = parsed && parsed.plainText === line ? parsed.rubies : null;
      const segments = tokenizeLine(line, wordsByLine.get(i) || []);
      const inner = segments.map(seg => {
        const html = renderSliceWithRuby(line, seg.start, seg.end, rubies);
        if (seg.word) {
          return `<span class="word" data-line="${i}" data-surface="${escapeHtml(seg.surface)}">${html}</span>`;
        }
        return html;
      }).join('');
      const cn = translations[i] ? `<div class="lyric-cn">${escapeHtml(translations[i])}</div>` : '';
      const lineGrammars = grammarByLine.get(i) || [];
      const grammarHtml = lineGrammars.length
        ? `<div class="lyric-grammar-row">${lineGrammars.map((g, gi) =>
            `<button type="button" class="grammar-tag" data-line="${i}" data-gidx="${gi}">语法 · ${escapeHtml(g.pattern)}</button>`
          ).join('')}</div>`
        : '';
      return `<div class="lyric-line" data-line="${i}"><div class="lyric-jp">${inner}</div>${cn}${grammarHtml}</div>`;
    }).join('');
  }

  let grammarModalSeq = 0;

  function showGrammarModal(g) {
    if (!grammarModal) return;
    hideWordCard();
    const seq = ++grammarModalSeq;
    grammarTitleEl.textContent = g.pattern;
    const lineText = lines[g.line] || '';
    const lineCn = translations[g.line] || '';
    const initialRelatedHtml = allSongsCache
      ? renderRelatedGrammarHtml(findCrossSongGrammarExamples(g, id, allSongsCache, 5))
      : '';

    grammarBodyEl.innerHTML = `
      <div class="grammar-card-meaning">${escapeHtml(g.meaning)}</div>
      <div class="grammar-section">
        <div class="grammar-section-label">接续</div>
        <div class="grammar-formation">${escapeHtml(g.formation)}</div>
      </div>
      ${g.resultPos ? `
        <div class="grammar-pos-row">
          <span class="grammar-section-label">变形后</span>
          <span class="grammar-pos-pill">${escapeHtml(g.resultPos)}</span>
        </div>
      ` : ''}
      <div class="grammar-section">
        <div class="grammar-section-label">语法说明</div>
        <div class="grammar-explanation">${escapeHtml(g.explanation)}</div>
      </div>
      ${lineText ? `
        <div class="grammar-section">
          <div class="grammar-section-label">本曲例句</div>
          <div class="example-line">${highlightExample(lineText, g.surface)}</div>
          ${lineCn ? `<div class="grammar-ex-cn">${escapeHtml(lineCn)}</div>` : ''}
        </div>` : ''}
      <div id="grammar-modal-related">${initialRelatedHtml}</div>`;

    grammarModal.hidden = false;
    document.body.classList.add('modal-open');

    if (!allSongsCache) {
      loadAllSongs().then(allSongs => {
        if (seq !== grammarModalSeq || grammarModal.hidden) return;
        const container = document.getElementById('grammar-modal-related');
        if (!container) return;
        container.innerHTML = renderRelatedGrammarHtml(findCrossSongGrammarExamples(g, id, allSongs, 5));
      }).catch(() => {});
    }
  }

  function closeGrammarModal() {
    if (!grammarModal) return;
    grammarModal.hidden = true;
    document.body.classList.remove('modal-open');
  }

  if (grammarCloseBtn) grammarCloseBtn.addEventListener('click', closeGrammarModal);
  if (grammarBackdrop) grammarBackdrop.addEventListener('click', closeGrammarModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && grammarModal && !grammarModal.hidden) closeGrammarModal();
  });

  renderLyrics();

  window.BandoriSongContext = {
    id,
    song,
    updateWords(newWords) {
      song.words = newWords;
      renderLyrics();
    },
    updateGrammar(newGrammar) {
      song.grammar = newGrammar;
      renderLyrics();
    }
  };
  document.dispatchEvent(new CustomEvent('bandori:song-ready', { detail: window.BandoriSongContext }));

  lyricsEl.addEventListener('click', (e) => {
    const gBtn = e.target.closest('.grammar-tag');
    if (gBtn) {
      const line = Number(gBtn.dataset.line);
      const gi = Number(gBtn.dataset.gidx);
      const g = (grammarByLine.get(line) || [])[gi];
      if (g) showGrammarModal(g);
      return;
    }
    const wordEl = e.target.closest('.word');
    if (!wordEl) return;
    const line = Number(wordEl.dataset.line);
    const surface = wordEl.dataset.surface;
    const words = wordsByLine.get(line) || [];
    const word = words.find(w => w.surface === surface);
    if (word) showWordCard({ ...word, lineText: lines[line] }, wordEl);
  });

  const applyTranslation = () => {
    document.body.classList.toggle('show-cn', toggleEl.checked);
  };
  toggleEl.addEventListener('change', applyTranslation);
  applyTranslation();

  if (toggleRubyEl) {
    const applyRuby = () => {
      document.body.classList.toggle('hide-ruby', !toggleRubyEl.checked);
    };
    toggleRubyEl.addEventListener('change', applyRuby);
    applyRuby();
  }

  if (toggleGrammarEl) {
    const applyGrammar = () => {
      document.body.classList.toggle('show-grammar', toggleGrammarEl.checked);
    };
    toggleGrammarEl.addEventListener('change', applyGrammar);
    applyGrammar();
  }
})();
