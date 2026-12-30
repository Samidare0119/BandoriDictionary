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
  fetchJSON('data/songs.json').then(idx => {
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
  }).catch(() => {});

  const toggleRubyEl = document.getElementById('toggle-ruby');
  const wordsByLine = new Map();
  const lines = song.lines || [];
  const rubyLines = song.rubyLines || [];
  const translations = song.translations || [];

  function renderLyrics() {
    wordsByLine.clear();
    for (const w of (song.words || [])) {
      if (!wordsByLine.has(w.line)) wordsByLine.set(w.line, []);
      wordsByLine.get(w.line).push(w);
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
      return `<div class="lyric-line" data-line="${i}"><div class="lyric-jp">${inner}</div>${cn}</div>`;
    }).join('');
  }

  renderLyrics();

  window.BandoriSongContext = {
    id,
    song,
    updateWords(newWords) {
      song.words = newWords;
      renderLyrics();
    }
  };
  document.dispatchEvent(new CustomEvent('bandori:song-ready', { detail: window.BandoriSongContext }));

  lyricsEl.addEventListener('click', (e) => {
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
})();
