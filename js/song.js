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

  // 用专辑封面作为虚化背景，并应用歌曲专属生词高亮色（不阻塞歌词渲染）
  fetchJSON('data/songs.json').then(idx => {
    const meta = (idx.songs || []).find(s => s.id === id);
    if (!meta) return;
    if (meta.cover) {
      const coverBgImg = document.getElementById('cover-bg-img');
      if (coverBgImg) coverBgImg.style.backgroundImage = `url("${meta.cover}")`;
    }
    if (meta.highlight) {
      const root = document.documentElement.style;
      if (meta.highlight.color) root.setProperty('--word-color', meta.highlight.color);
      if (meta.highlight.underline) root.setProperty('--word-underline', meta.highlight.underline);
      if (meta.highlight.soft) root.setProperty('--word-soft', meta.highlight.soft);
      if (meta.highlight.mark) root.setProperty('--mark', meta.highlight.mark);
    }
  }).catch(() => {});

  const wordsByLine = new Map();
  for (const w of (song.words || [])) {
    if (!wordsByLine.has(w.line)) wordsByLine.set(w.line, []);
    wordsByLine.get(w.line).push(w);
  }

  const lines = song.lines || [];
  const translations = song.translations || [];

  lyricsEl.innerHTML = lines.map((line, i) => {
    if (line.trim() === '') return '<div class="lyric-line spacer"></div>';
    const segments = tokenizeLine(line, wordsByLine.get(i) || []);
    const inner = segments.map(seg => {
      if (seg.word) {
        return `<span class="word" data-line="${i}" data-surface="${escapeHtml(seg.surface)}">${escapeHtml(seg.surface)}</span>`;
      }
      return escapeHtml(seg.text);
    }).join('');
    const cn = translations[i] ? `<div class="lyric-cn">${escapeHtml(translations[i])}</div>` : '';
    return `<div class="lyric-line" data-line="${i}"><div class="lyric-jp">${inner}</div>${cn}</div>`;
  }).join('');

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
})();
