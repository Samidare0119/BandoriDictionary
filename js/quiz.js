// ===== 假名 / 罗马音工具 =====

const ROMAJI = {
  'あ':'a','い':'i','う':'u','え':'e','お':'o',
  'か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
  'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so',
  'た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
  'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no',
  'は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
  'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
  'や':'ya','ゆ':'yu','よ':'yo',
  'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro',
  'わ':'wa','を':'wo','ん':'n',
  'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
  'ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
  'だ':'da','ぢ':'ji','づ':'zu','で':'de','ど':'do',
  'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
  'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po',
  'ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o',
  'ゃ':'ya','ゅ':'yu','ょ':'yo'
};

// 片假名 → 平假名
function toHiragana(s) {
  return s.replace(/[\u30A1-\u30F6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

// 假名 → 罗马音（修正黑本式）
function toRomaji(kana) {
  const k = toHiragana(kana);
  let out = '';
  for (let i = 0; i < k.length; i++) {
    const ch = k[i], next = k[i + 1];
    if (ch === 'っ') { // 促音：双写下一个辅音
      const n = ROMAJI[next] || '';
      if (n) out += n[0];
      continue;
    }
    if (ch === 'ん') { // 拨音：b/m/p 前写作 m，其余 n
      out += (next && 'ばびぶべぼぱぴぷぺぽまみむめも'.includes(next)) ? 'm' : 'n';
      continue;
    }
    if (next && 'ゃゅょ'.includes(next)) { // 拗音
      const base = ROMAJI[ch] || '', small = ROMAJI[next] || '';
      if (base && small) { out += base.slice(0, -1) + small.slice(1); i++; continue; }
    }
    out += ROMAJI[ch] || ch;
  }
  return out;
}

function normalizeRomaji(s) {
  return s.toLowerCase().replace(/[^a-z]/g, '');
}

function isKanjiChar(ch) {
  return /[\u4E00-\u9FAF\u3400-\u4DBF々ヶ]/.test(ch);
}

function isHiraganaChar(ch) {
  return /[\u3041-\u3096ー]/.test(ch);
}

// 支持部分汉字 + 其余汉字用假名书写（例如：降り頻る → ふり頻る / 降りしきる）
function checkPartialKanji(inputHira, lemma, readingHira) {
  if (!lemma || !readingHira) return false;
  const memo = new Set();

  function dfs(li, ii, ri) {
    if (li === lemma.length) return ii === inputHira.length && ri === readingHira.length;
    const key = `${li},${ii},${ri}`;
    if (memo.has(key)) return false;

    const ch = lemma[li];
    if (!isKanjiChar(ch)) {
      const chHira = toHiragana(ch);
      if (ii < inputHira.length && ri < readingHira.length &&
          inputHira[ii] === chHira && readingHira[ri] === chHira) {
        if (dfs(li + 1, ii + 1, ri + 1)) return true;
      }
      memo.add(key);
      return false;
    }

    // 1) 该汉字位置用户写了原汉字
    if (ii < inputHira.length && inputHira[ii] === ch) {
      for (let k = 1; ri + k <= readingHira.length; k++) {
        if (dfs(li + 1, ii + 1, ri + k)) return true;
      }
    }

    // 2) 该汉字位置用户写了对应的假名
    for (let k = 1; ii + k <= inputHira.length && ri + k <= readingHira.length; k++) {
      const ic = inputHira[ii + k - 1];
      if (!isHiraganaChar(ic) || ic !== readingHira[ri + k - 1]) break;
      if (dfs(li + 1, ii + k, ri + k)) return true;
    }

    memo.add(key);
    return false;
  }

  return dfs(0, 0, 0);
}

// 判对：假名（平/片不区分）· 汉字（辞书形）· 部分汉字+假名 · 罗马音（不分大小写）
function checkAnswer(input, word) {
  const raw = (input || '').trim().replace(/\s+/g, '');
  if (!raw) return false;
  const inputHira = toHiragana(raw);
  const readingHira = toHiragana(word.reading || '');
  if (inputHira === readingHira) return true;
  if (raw === word.lemma) return true;
  if (checkPartialKanji(inputHira, word.lemma, readingHira)) return true;
  if (normalizeRomaji(raw) === normalizeRomaji(toRomaji(word.reading))) return true;
  return false;
}

// ===== 背单词主逻辑 =====
(async function () {
  const quizEl = document.getElementById('quiz');
  const progressEl = document.getElementById('quiz-progress');
  const shuffleEl = document.getElementById('toggle-shuffle');
  const pickerEl = document.getElementById('song-picker');
  const pickerPanelEl = document.getElementById('picker-panel');
  const pickerSearchEl = document.getElementById('picker-search');
  const pickerBandsEl = document.getElementById('picker-bands');
  const pickerListEl = document.getElementById('picker-list');
  const pickerSummaryEl = document.getElementById('picker-summary');
  const pickerAllBtn = document.getElementById('picker-all');
  const pickerClearBtn = document.getElementById('picker-clear');
  const pickerToggleBtn = document.getElementById('picker-toggle');

  let loadedSongs = [];
  try {
    const index = await fetchJSON('data/songs.json');
    for (const s of index.songs || []) {
      const song = await fetchJSON('data/songs/' + encodeURIComponent(s.id) + '.json');
      const seenInSong = new Set();
      const words = [];
      for (const w of song.words || []) {
        if (seenInSong.has(w.lemma)) continue;
        seenInSong.add(w.lemma);
        words.push({
          lemma: w.lemma, reading: w.reading, pos: w.pos, meaning: w.meaning,
          accent: w.accent,
          origin: w.origin || '',
          surface: w.surface, lineText: (song.lines || [])[w.line] || '', song: song.title
        });
      }
      loadedSongs.push({
        id: s.id,
        title: song.title || s.title,
        reading: song.reading || s.reading || '',
        band: song.band || s.band || '',
        cover: s.cover || '',
        words
      });
    }
  } catch (err) {
    quizEl.innerHTML = '<p class="error">加载失败：' + escapeHtml(err.message) + '</p>';
    return;
  }

  const songsWithWords = loadedSongs.filter(s => s.words.length > 0);
  if (!songsWithWords.length) {
    quizEl.innerHTML = '<p class="empty">还没有生词，先去歌词里标注吧。</p>';
    return;
  }

  // 支持通过 ?songs=id1,id2 指定初始勾选；否则默认勾选所有含生词的歌曲
  const urlSongs = (new URLSearchParams(location.search).get('songs') || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  const validIds = new Set(songsWithWords.map(s => s.id));
  const initialIds = urlSongs.filter(id => validIds.has(id));
  const selectedIds = new Set(initialIds.length ? initialIds : songsWithWords.map(s => s.id));

  let items = [];
  let order = [];
  let pos = 0;
  let nextTimer = null;

  function buildItems() {
    const byLemma = new Map();
    for (const s of loadedSongs) {
      if (!selectedIds.has(s.id)) continue;
      for (const w of s.words) {
        const ex = { surface: w.surface, lineText: w.lineText, song: w.song };
        const existing = byLemma.get(w.lemma);
        if (existing) {
          existing.examples.push(ex);
        } else {
          byLemma.set(w.lemma, {
            lemma: w.lemma,
            reading: w.reading,
            pos: w.pos,
            meaning: w.meaning,
            accent: w.accent,
            origin: w.origin || '',
            examples: [ex],
          });
        }
      }
    }
    return [...byLemma.values()];
  }

  const bands = [...new Set(loadedSongs.map(s => s.band).filter(Boolean))];
  let activeBand = 'ALL';

  function renderBandPills() {
    const opts = [{ key: 'ALL', label: '全部乐队' }, ...bands.map(b => ({ key: b, label: b }))];
    pickerBandsEl.innerHTML = opts.map(o => `
      <button type="button"
        class="picker-band-pill${activeBand === o.key ? ' is-active' : ''}"
        data-band="${escapeHtml(o.key)}"
        aria-pressed="${activeBand === o.key ? 'true' : 'false'}">
        ${escapeHtml(o.label)}
      </button>`).join('');
  }
  renderBandPills();

  if (loadedSongs.length > 6) {
    pickerPanelEl.hidden = true;
    pickerToggleBtn.textContent = '展开';
    pickerToggleBtn.setAttribute('aria-expanded', 'false');
  }

  function getFilteredSongs() {
    const q = (pickerSearchEl.value || '').trim().toLowerCase();
    return loadedSongs.filter(s => {
      if (activeBand !== 'ALL' && s.band !== activeBand) return false;
      if (!q) return true;
      return (s.title || '').toLowerCase().includes(q)
        || (s.reading || '').toLowerCase().includes(q)
        || (s.band || '').toLowerCase().includes(q);
    });
  }

  function renderPicker() {
    pickerEl.hidden = false;
    pickerSummaryEl.textContent =
      `已选 ${selectedIds.size} / ${songsWithWords.length} 首 · 共 ${items.length} 词`;

    const filtered = getFilteredSongs();
    const filteredWithWords = filtered.filter(s => s.words.length > 0);
    const isFiltered = Boolean((pickerSearchEl.value || '').trim() || activeBand !== 'ALL');
    pickerAllBtn.textContent = isFiltered ? '全选当前' : '全选';
    pickerClearBtn.textContent = isFiltered ? '清空当前' : '清空';
    pickerAllBtn.disabled = filteredWithWords.length === 0 || filteredWithWords.every(s => selectedIds.has(s.id));
    pickerClearBtn.disabled = filteredWithWords.every(s => !selectedIds.has(s.id));

    if (!filtered.length) {
      pickerListEl.innerHTML = '<div class="song-pick-empty">没有匹配的歌曲</div>';
      return;
    }

    pickerListEl.innerHTML = filtered.map(s => {
      const hasWords = s.words.length > 0;
      const active = selectedIds.has(s.id);
      const coverHtml = s.cover
        ? `<img class="song-pick-cover" src="${escapeHtml(s.cover)}" alt="">`
        : `<span class="song-pick-ph">${escapeHtml((s.title || '?')[0])}</span>`;
      return `
        <label class="song-pick-row${active ? ' is-selected' : ''}${hasWords ? '' : ' is-disabled'}">
          <input type="checkbox" class="song-pick-cb" data-id="${escapeHtml(s.id)}" ${active ? 'checked' : ''} ${hasWords ? '' : 'disabled'}>
          ${coverHtml}
          <span class="song-pick-info">
            <span class="song-pick-title">${escapeHtml(s.title)}</span>
            ${s.band ? `<span class="song-pick-band">${escapeHtml(s.band)}</span>` : ''}
          </span>
          <span class="song-pick-count">${s.words.length} 词</span>
        </label>`;
    }).join('');
  }

  function buildOrder() {
    const arr = items.map((_, i) => i);
    if (shuffleEl.checked) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
    }
    return arr;
  }

  function restart(opts = {}) {
    if (nextTimer) { clearTimeout(nextTimer); nextTimer = null; }
    items = buildItems();
    order = buildOrder();
    pos = 0;
    renderPicker();
    render(opts);
  }

  function blankedExample(lineText, surface) {
    const idx = lineText.indexOf(surface);
    if (idx === -1) return escapeHtml(lineText);
    return escapeHtml(lineText.slice(0, idx)) +
      '<span class="quiz-blank">＿＿＿</span>' +
      escapeHtml(lineText.slice(idx + surface.length));
  }

  function render(opts = {}) {
    const shouldFocus = opts.focus !== false;
    if (!items.length) {
      progressEl.textContent = '未选择歌曲';
      quizEl.innerHTML = `
        <div class="quiz-card">
          <p class="empty">请先在上方选择至少一首歌作为本次词表。</p>
        </div>`;
      return;
    }
    if (pos >= order.length) {
      progressEl.textContent = '本轮完成';
      quizEl.innerHTML = `
        <div class="quiz-done">
          <div class="quiz-done-emoji">🎉</div>
          <div class="quiz-done-title">本轮完成！</div>
          <p>已完成所选 ${selectedIds.size} 首歌的 ${items.length} 个词。可再来一轮或调整上方词表。</p>
          <button class="btn btn-primary" id="quiz-restart">再来一轮</button>
        </div>`;
      document.getElementById('quiz-restart').onclick = () => restart({ focus: true });
      return;
    }
    const w = items[order[pos]];
    const songNames = w.examples.map(ex => ex.song).join(' / ');
    progressEl.textContent = '第 ' + (pos + 1) + ' / ' + order.length + ' 个 · ' + songNames;

    const examplesHtml = w.examples.length === 1
      ? `<div class="quiz-example">${blankedExample(w.examples[0].lineText, w.examples[0].surface)}</div>`
      : `<div class="quiz-examples">${w.examples.map(ex => `
          <div class="quiz-example-item">
            <div class="quiz-example">${blankedExample(ex.lineText, ex.surface)}</div>
            <div class="quiz-example-song">《${escapeHtml(ex.song)}》</div>
          </div>`).join('')}
        </div>`;

    quizEl.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-pos"><span class="word-card-pos">${escapeHtml(w.pos)}</span></div>
        <div class="quiz-meaning">${escapeHtml(w.meaning)}</div>
        ${examplesHtml}
        <div class="quiz-hint">写出辞书形（假名 / 汉字 / 罗马音均可）</div>
        <form class="quiz-form" id="quiz-form" autocomplete="off">
          <input class="quiz-input" id="quiz-input" type="text" placeholder="输入日语…" autocapitalize="off" autocorrect="off" spellcheck="false">
          <button class="btn btn-primary" type="submit">检查</button>
        </form>
        <button class="btn btn-ghost" id="quiz-reveal">显示答案</button>
        <div class="quiz-feedback" id="quiz-feedback"></div>
      </div>`;

    const input = document.getElementById('quiz-input');
    const form = document.getElementById('quiz-form');
    const submitBtn = form.querySelector('button[type="submit"]');
    const revealBtn = document.getElementById('quiz-reveal');
    const feedback = document.getElementById('quiz-feedback');
    let revealed = false;
    if (shouldFocus) input.focus();

    form.onsubmit = (e) => {
      e.preventDefault();
      if (checkAnswer(input.value, w)) {
        if (revealed) {
          pos++;
          render({ focus: true });
          return;
        }
        const pitchHtml = renderPitchAccent(w.reading, w.accent);
        feedback.innerHTML = `
          <div class="correct">✓ 正确！</div>
          <div class="quiz-answer">
            <div>辞书形（汉字）：<b>${escapeHtml(w.lemma)}</b></div>
            <div>假名：${escapeHtml(w.reading)}</div>
            ${pitchHtml ? `<div class="quiz-answer-pitch">声调：${pitchHtml}</div>` : ''}
            ${w.origin ? `<div>词源：${escapeHtml(w.origin)}</div>` : ''}
          </div>
          <div class="quiz-next"><button class="btn btn-primary" id="quiz-next">下一个 →</button></div>`;
        form.style.display = 'none';
        revealBtn.style.display = 'none';
        const nextBtn = document.getElementById('quiz-next');
        nextBtn.onclick = () => { pos++; render({ focus: true }); };
        nextBtn.focus();
      } else if (revealed) {
        const msgEl = document.getElementById('quiz-retype-msg');
        if (msgEl) msgEl.innerHTML = '<span class="wrong">✗ 输入有误，请再输入一遍正确答案</span>';
        input.select();
      } else {
        feedback.innerHTML = '<span class="wrong">✗ 不对，再试试</span>';
        input.select();
      }
    };

    revealBtn.onclick = () => {
      revealed = true;
      const pitchHtml = renderPitchAccent(w.reading, w.accent);
      feedback.innerHTML = `
        <div class="quiz-retype-hint" id="quiz-retype-msg">请手动输入一遍正确答案以进入下一个词</div>
        <div class="quiz-answer">
          <div>辞书形：<b>${escapeHtml(w.lemma)}</b></div>
          <div>假名：${escapeHtml(w.reading)}</div>
          ${pitchHtml ? `<div class="quiz-answer-pitch">声调：${pitchHtml}</div>` : ''}
          <div>罗马音：${escapeHtml(toRomaji(w.reading))}</div>
          ${w.origin ? `<div>词源：${escapeHtml(w.origin)}</div>` : ''}
        </div>`;
      revealBtn.style.display = 'none';
      if (submitBtn) submitBtn.textContent = '确认';
      input.value = '';
      input.placeholder = '输入一遍正确答案…';
      input.focus();
    };
  }

  pickerListEl.addEventListener('change', (e) => {
    const cb = e.target.closest('.song-pick-cb');
    if (!cb || cb.disabled) return;
    const id = cb.dataset.id;
    if (cb.checked) selectedIds.add(id);
    else selectedIds.delete(id);
    restart({ focus: false });
  });

  pickerSearchEl.addEventListener('input', renderPicker);
  pickerBandsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.picker-band-pill');
    if (!btn) return;
    activeBand = btn.dataset.band;
    renderBandPills();
    renderPicker();
  });

  pickerAllBtn.onclick = () => {
    getFilteredSongs().forEach(s => { if (s.words.length > 0) selectedIds.add(s.id); });
    restart({ focus: false });
  };

  pickerClearBtn.onclick = () => {
    getFilteredSongs().forEach(s => selectedIds.delete(s.id));
    restart({ focus: false });
  };

  pickerToggleBtn.onclick = () => {
    const collapsed = pickerPanelEl.hidden;
    pickerPanelEl.hidden = !collapsed;
    pickerToggleBtn.textContent = collapsed ? '收起' : '展开';
    pickerToggleBtn.setAttribute('aria-expanded', String(collapsed));
  };

  shuffleEl.onchange = () => restart({ focus: true });
  restart({ focus: true });
})();
