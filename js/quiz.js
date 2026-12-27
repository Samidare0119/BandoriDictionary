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

// 判对：假名（平/片不区分）· 汉字（辞书形）· 罗马音（不分大小写）
function checkAnswer(input, word) {
  const raw = (input || '').trim().replace(/\s+/g, '');
  if (!raw) return false;
  if (toHiragana(raw) === toHiragana(word.reading)) return true;
  if (raw === word.lemma) return true;
  if (normalizeRomaji(raw) === normalizeRomaji(toRomaji(word.reading))) return true;
  return false;
}

// ===== 背单词主逻辑 =====
(async function () {
  const quizEl = document.getElementById('quiz');
  const progressEl = document.getElementById('quiz-progress');
  const shuffleEl = document.getElementById('toggle-shuffle');

  let items = [];
  try {
    const index = await fetchJSON('data/songs.json');
    const seen = new Set();
    for (const s of index.songs || []) {
      const song = await fetchJSON('data/songs/' + encodeURIComponent(s.id) + '.json');
      for (const w of song.words || []) {
        if (seen.has(w.lemma)) continue;
        seen.add(w.lemma);
        items.push({
          lemma: w.lemma, reading: w.reading, pos: w.pos, meaning: w.meaning,
          surface: w.surface, lineText: (song.lines || [])[w.line] || '', song: song.title
        });
      }
    }
  } catch (err) {
    quizEl.innerHTML = '<p class="error">加载失败：' + escapeHtml(err.message) + '</p>';
    return;
  }
  if (!items.length) {
    quizEl.innerHTML = '<p class="empty">还没有生词，先去歌词里标注吧。</p>';
    return;
  }

  let order = [];
  let pos = 0;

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
  function restart() { order = buildOrder(); pos = 0; render(); }

  function blankedExample(lineText, surface) {
    const idx = lineText.indexOf(surface);
    if (idx === -1) return escapeHtml(lineText);
    return escapeHtml(lineText.slice(0, idx)) +
      '<span class="quiz-blank">＿＿＿</span>' +
      escapeHtml(lineText.slice(idx + surface.length));
  }

  function render() {
    if (pos >= order.length) {
      progressEl.textContent = '本轮完成';
      quizEl.innerHTML = `
        <div class="quiz-done">
          <div class="quiz-done-emoji">🎉</div>
          <div class="quiz-done-title">本轮完成！</div>
          <p>共 ${items.length} 个词。可再来一轮或切换顺序。</p>
          <button class="btn btn-primary" id="quiz-restart">再来一轮</button>
        </div>`;
      document.getElementById('quiz-restart').onclick = restart;
      return;
    }
    const w = items[order[pos]];
    progressEl.textContent = '第 ' + (pos + 1) + ' / ' + order.length + ' 个 · ' + w.song;

    quizEl.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-pos"><span class="word-card-pos">${escapeHtml(w.pos)}</span></div>
        <div class="quiz-meaning">${escapeHtml(w.meaning)}</div>
        <div class="quiz-example">${blankedExample(w.lineText, w.surface)}</div>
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
    const revealBtn = document.getElementById('quiz-reveal');
    const feedback = document.getElementById('quiz-feedback');
    input.focus();

    form.onsubmit = (e) => {
      e.preventDefault();
      if (checkAnswer(input.value, w)) {
        feedback.innerHTML = '<span class="correct">✓ 正确！</span>';
        form.style.display = 'none';
        revealBtn.style.display = 'none';
        setTimeout(() => { pos++; render(); }, 700);
      } else {
        feedback.innerHTML = '<span class="wrong">✗ 不对，再试试</span>';
        input.select();
      }
    };

    revealBtn.onclick = () => {
      feedback.innerHTML = `
        <div class="quiz-answer">
          <div>辞书形：<b>${escapeHtml(w.lemma)}</b></div>
          <div>假名：${escapeHtml(w.reading)}</div>
          <div>罗马音：${escapeHtml(toRomaji(w.reading))}</div>
        </div>
        <div class="quiz-next"><button class="btn btn-primary" id="quiz-next">下一个 →</button></div>`;
      form.style.display = 'none';
      revealBtn.style.display = 'none';
      document.getElementById('quiz-next').onclick = () => { pos++; render(); };
    };
  }

  shuffleEl.onchange = restart;
  restart();
})();
