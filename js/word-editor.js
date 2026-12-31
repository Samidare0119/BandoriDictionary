// 网页端生词添加器：歌词划词 / 词表批量输入 + DeepSeek AI 按规则解析 + 边界词确认 + 直连 GitHub 提交
(function () {
  const STORAGE_KEY = 'bandori_dict_settings';
  const POS_LIST = ['動詞・自動', '動詞・他動', '名詞', 'い形', 'な形', '副詞'];

  const openBtn = document.getElementById('open-word-editor');
  const modal = document.getElementById('editor-modal');
  const backdrop = document.getElementById('editor-backdrop');
  const closeBtn = document.getElementById('editor-close');
  const toggleSettingsBtn = document.getElementById('editor-toggle-settings');
  const settingsBox = document.getElementById('editor-settings');
  const cfgTokenEl = document.getElementById('cfg-github-token');
  const cfgDeepseekEl = document.getElementById('cfg-deepseek-key');
  const cfgModelEl = document.getElementById('cfg-deepseek-model');
  const cfgRepoEl = document.getElementById('cfg-github-repo');
  const cfgSaveBtn = document.getElementById('cfg-save');
  const cfgStatusEl = document.getElementById('cfg-status');

  const inputEl = document.getElementById('editor-input');
  const inputLabelEl = document.getElementById('editor-input-label');
  const modeTabBtns = modal.querySelectorAll('.editor-mode-tab');
  const analyzeBtn = document.getElementById('editor-analyze');
  const statusEl = document.getElementById('editor-status');
  const questionsEl = document.getElementById('editor-questions');
  const previewEl = document.getElementById('editor-preview');
  const selectionPill = document.getElementById('selection-add-pill');
  const lyricsEl = document.getElementById('lyrics');

  if (!openBtn || !modal) return;

  let ctx = window.BandoriSongContext || null;
  let editorMode = 'word'; // 'word' | 'grammar'
  let lastAnalysis = null; // { mode, entries: [], questions: [], choices: Map, notFound: [] }
  let pendingSelection = '';

  function inferDefaultRepo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    const seg = location.pathname.split('/').filter(Boolean)[0];
    if (m && seg) return `${m[1]}/${seg}`;
    return 'Samidare0119/BandoriDictionary';
  }

  const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        githubToken: (raw.githubToken || '').trim(),
        deepseekKey: (raw.deepseekKey || '').trim(),
        deepseekModel: (raw.deepseekModel || DEFAULT_DEEPSEEK_MODEL).trim(),
        githubRepo: (raw.githubRepo || inferDefaultRepo()).trim(),
      };
    } catch (_) {
      return {
        githubToken: '',
        deepseekKey: '',
        deepseekModel: DEFAULT_DEEPSEEK_MODEL,
        githubRepo: inferDefaultRepo(),
      };
    }
  }

  function saveSettings(s) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }

  function syncSettingsForm() {
    const s = loadSettings();
    cfgTokenEl.value = s.githubToken;
    cfgDeepseekEl.value = s.deepseekKey;
    cfgModelEl.value = s.deepseekModel || DEFAULT_DEEPSEEK_MODEL;
    cfgRepoEl.value = s.githubRepo || inferDefaultRepo();
    const configured = Boolean(s.githubToken && s.deepseekKey);
    toggleSettingsBtn.textContent = configured ? 'API 设置 ✓' : 'API 设置（未配置）';
    return configured;
  }

  function setStatus(msg, type = '') {
    statusEl.textContent = msg;
    statusEl.className = 'editor-status' + (type ? ' is-' + type : '');
  }

  function openModal(prefillText = '') {
    const configured = syncSettingsForm();
    settingsBox.hidden = configured;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    if (prefillText) {
      const cur = inputEl.value.trim();
      const tokens = cur ? cur.split(/[\s\u3000,，、]+/) : [];
      if (!tokens.includes(prefillText)) {
        inputEl.value = cur ? `${cur} ${prefillText}` : prefillText;
      }
    }
    if (configured) inputEl.focus();
    else if (!cfgTokenEl.value) cfgTokenEl.focus();
    else cfgDeepseekEl.focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove('modal-open');
  }

  function onSongReady(detail) {
    ctx = detail;
    openBtn.hidden = false;
  }

  if (ctx) onSongReady(ctx);
  document.addEventListener('bandori:song-ready', (e) => onSongReady(e.detail));

  openBtn.addEventListener('click', () => openModal());
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  toggleSettingsBtn.addEventListener('click', () => {
    settingsBox.hidden = !settingsBox.hidden;
    cfgStatusEl.textContent = '';
  });

  cfgSaveBtn.addEventListener('click', () => {
    const next = {
      githubToken: cfgTokenEl.value.trim(),
      deepseekKey: cfgDeepseekEl.value.trim(),
      deepseekModel: cfgModelEl.value.trim() || DEFAULT_DEEPSEEK_MODEL,
      githubRepo: cfgRepoEl.value.trim() || inferDefaultRepo(),
    };
    saveSettings(next);
    const ok = syncSettingsForm();
    cfgStatusEl.textContent = ok ? '✓ 已保存到本地浏览器' : '已保存（请补全 Token 和 Key）';
    if (ok) {
      setTimeout(() => {
        settingsBox.hidden = true;
        cfgStatusEl.textContent = '';
      }, 600);
    }
  });

  // ===== 歌词划词浮动按钮 =====
  function checkSelection() {
    if (!ctx || !modal.hidden) {
      selectionPill.hidden = true;
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      selectionPill.hidden = true;
      return;
    }
    const text = sel.toString().trim().replace(/\s+/g, ' ');
    if (!text || text.length > 30) {
      selectionPill.hidden = true;
      return;
    }
    const anchor = sel.anchorNode && (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
    if (!anchor || !lyricsEl.contains(anchor) || !anchor.closest('.lyric-jp')) {
      selectionPill.hidden = true;
      return;
    }
    pendingSelection = text;
    selectionPill.textContent = `＋ 加入「${text.length > 12 ? text.slice(0, 12) + '…' : text}」`;
    selectionPill.hidden = false;
  }

  document.addEventListener('mouseup', () => setTimeout(checkSelection, 10));
  document.addEventListener('touchend', () => setTimeout(checkSelection, 50));
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) selectionPill.hidden = true;
  });

  selectionPill.addEventListener('click', () => {
    const text = pendingSelection;
    selectionPill.hidden = true;
    if (window.getSelection) window.getSelection().removeAllRanges();
    openModal(text);
  });

  // ===== 校验与格式化（与 validate.cjs / fetch-netease.mjs 对齐）=====
  function validateWords(lines, words) {
    const REQUIRED = ['line', 'surface', 'lemma', 'reading', 'pos', 'meaning'];
    const byLine = new Map();
    const errors = [];

    for (const w of words) {
      for (const k of REQUIRED) {
        if (w[k] === undefined || w[k] === null || w[k] === '') {
          errors.push(`词条「${w.surface || w.lemma || '?'}」缺少字段 ${k}`);
        }
      }
      if (!POS_LIST.includes(w.pos)) {
        errors.push(`词条「${w.lemma}」词性不合法：${w.pos}`);
      }
      if (!Number.isInteger(w.line) || w.line < 0 || w.line >= lines.length) {
        errors.push(`词条「${w.surface}」行号越界：${w.line}`);
        continue;
      }
      if (!byLine.has(w.line)) byLine.set(w.line, []);
      byLine.get(w.line).push(w);
    }

    for (const [lineIdx, lineWords] of byLine.entries()) {
      const line = lines[lineIdx];
      const sorted = [...lineWords].sort((a, b) => line.indexOf(a.surface) - line.indexOf(b.surface));
      let cursor = 0;
      let recon = '';
      for (const w of sorted) {
        const idx = line.indexOf(w.surface, cursor);
        if (idx === -1) {
          errors.push(`第 ${lineIdx} 行未找到或与同句词条重叠：「${w.surface}」`);
          continue;
        }
        if (idx > cursor) recon += line.slice(cursor, idx);
        recon += w.surface;
        cursor = idx + w.surface.length;
      }
      if (cursor < line.length) recon += line.slice(cursor);
      if (recon !== line) {
        errors.push(`第 ${lineIdx} 行分词还原失败`);
      }
    }
    return errors;
  }

  function sortWords(lines, words) {
    return [...words].sort((a, b) => {
      if (a.line !== b.line) return a.line - b.line;
      const la = lines[a.line] || '';
      const lb = lines[b.line] || '';
      return la.indexOf(a.surface) - lb.indexOf(b.surface);
    });
  }

  function formatSongJson(song) {
    const fields = [
      `  "id": ${JSON.stringify(song.id)}`,
      `  "title": ${JSON.stringify(song.title)}`,
      `  "band": ${JSON.stringify(song.band)}`,
      `  "reading": ${JSON.stringify(song.reading || '')}`,
    ];
    if (song.neteaseId) {
      fields.push(`  "neteaseId": ${song.neteaseId}`);
    }
    const formatStrArr = (arr) => arr.length
      ? '[\n' + arr.map(s => '    ' + JSON.stringify(s)).join(',\n') + '\n  ]'
      : '[]';
    const formatWordsArr = (arr) => arr.length
      ? '[\n' + arr.map(w => {
        const ordered = {
          line: w.line,
          surface: w.surface,
          lemma: w.lemma,
          reading: w.reading,
          ...(w.accent !== undefined && w.accent !== null && w.accent !== '' ? { accent: Number(w.accent) } : {}),
          pos: w.pos,
          meaning: w.meaning,
          ...(w.origin ? { origin: w.origin } : {}),
        };
        return '    { ' + Object.entries(ordered).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }';
      }).join(',\n') + '\n  ]'
      : '[]';

    fields.push(`  "lines": ${formatStrArr(song.lines || [])}`);
    if (Array.isArray(song.rubyLines) && song.rubyLines.length) {
      fields.push(`  "rubyLines": ${formatStrArr(song.rubyLines)}`);
    }
    fields.push(`  "translations": ${formatStrArr(song.translations || [])}`);
    fields.push(`  "words": ${formatWordsArr(song.words || [])}`);
    if (Array.isArray(song.grammar) && song.grammar.length) {
      fields.push(`  "grammar": ${JSON.stringify(song.grammar, null, 2).replace(/\n/g, '\n  ')}`);
    }
    return '{\n' + fields.join(',\n') + '\n}\n';
  }

  function validateGrammar(lines, grammarList) {
    const REQ = ['line', 'surface', 'pattern', 'meaning', 'formation', 'explanation'];
    const errors = [];
    for (const g of grammarList) {
      for (const k of REQ) {
        if (g[k] === undefined || g[k] === null || g[k] === '') {
          errors.push(`语法「${g.pattern || g.surface || '?'}」缺少字段 ${k}`);
        }
      }
      if (!Number.isInteger(g.line) || g.line < 0 || g.line >= lines.length) {
        errors.push(`语法「${g.pattern || g.surface}」行号越界：${g.line}`);
      } else if (!lines[g.line].includes(g.surface)) {
        errors.push(`第 ${g.line} 行未找到语法片段「${g.surface}」`);
      }
    }
    return errors;
  }

  function buildGrammarPrompt(song, rawInput) {
    const numberedLines = (song.lines || []).map((l, i) => `${i}: ${l}`).join('\n');
    const existingList = (song.grammar || []).map(g => `${g.pattern}(line ${g.line}: ${g.surface})`).join('、');

    return `你是 BandoriDictionary 的日语歌词语法讲解助手。请严格按以下规则解析用户给出的语法片段或歌词句，生成包含完整语法介绍和拓展例句的 JSON。

## 核心规则
1. **字段要求**：
   - line: 整数，0-based 行号（对应下方歌词行号），必须在 lines[line] 中出现该语法。
   - surface: 字符串，必须与 lines[line] 中的实际写法逐字完全一致（如 "溶けてく"、"傷ついたって"、"終わらせてはいけない"）。
   - pattern: 简洁规范的语法句型标题（如 "〜ていく（口语：〜てく）"、"〜たって"、"〜てはいけない"）。
   - meaning: 简洁中文核心含义。
   - formation: 接续方式（说明前接动词/形容词/名词的什么活用形，以及口语缩约规则）。
   - explanation: 完整语法说明（详细讲解语法含义、语感/使用场景、与其他相近语法的区分，并结合本句歌词解释在句中的作用）。
   - examples: 数组，提供 2~3 个通用地道日语拓展例句，每条为 { "jp": "日文例句", "cn": "中文翻译" }。
2. 如果用户输入了整句歌词且其中包含多个值得学习的语法点，可提取所有重要语法点；若已经在「已有语法」中则跳过。
3. **边界确认（questions）**：如果用户输入过于宽泛、或者同一片段有两种不同语法切分方式拿不准，放入 questions 让用户单选；确定无疑的直接放进 entries。

## 歌词（行号: 文本）
${numberedLines}

## 已有语法（跳过勿重复）
${existingList || '（无）'}

## 用户输入
${rawInput}

## 输出 JSON 格式
{
  "entries": [
    {
      "line": 0,
      "surface": "...",
      "pattern": "...",
      "meaning": "...",
      "formation": "...",
      "explanation": "...",
      "examples": [{ "jp": "...", "cn": "..." }]
    }
  ],
  "questions": [],
  "notFound": []
}`;
  }

  // ===== Gemini AI 解析 =====
  function buildGeminiPrompt(song, rawInput) {
    const numberedLines = (song.lines || []).map((l, i) => `${i}: ${l}`).join('\n');
    const existingList = (song.words || []).map(w => `${w.lemma}(line ${w.line}: ${w.surface})`).join('、');

    return `你是 BandoriDictionary 的日语歌词生词标注助手。请严格按以下规则解析用户输入，并只输出合法 JSON。

## 输入模式（自动判断）
用户输入可能是**整句/多句歌词**，也可能是**空格分隔的词表**（或二者混合）：
- **当输入包含整句歌词或短语时（最重要！）**：必须对句子进行**全面逐词拆解**，把句中出现的**每一个实词**（名詞、動詞、い形、な形、副詞，包括常用基础实词如 現実、世界、心、声、今、中、何、必ず、どれだけ 等）全部提取并标注，**绝对不要只挑难词或漏掉基础词**！
- **仅跳过以下纯语法/非日语成分**：
  - 格助词/接续助词/终助词（は、が、を、に、で、へ、と、から、まで、より、の、も、や、て、ば、って、よ、ね、な 等）
  - 助动词/词尾活用（た、だ、ない、ます、です、れる、られる、たい、そう、よう 等，这些应包含在对应动词/形容词的 surface 中或直接跳过）
  - 标点符号、括号、纯英文歌词、纯拟声哼唱（如 La la la）
- **示例**：若用户输入「嵐の中で紡がれた」（假设该句在歌词第 37 行）：
  必须全面拆出：
  1. \`嵐\`（surface: "嵐", lemma: "嵐", reading: "あらし", accent: 1, pos: "名詞"）
  2. \`中\`（surface: "中", lemma: "中", reading: "なか", accent: 1, pos: "名詞"）
  3. \`紡がれた\`（surface: "紡がれた", lemma: "紡ぐ", reading: "つむぐ", accent: 2, pos: "動詞・他動"）
  不能漏掉「中」或「嵐」等任何实词！

## 核心标注规则
1. **词条字段**：
   - line: 整数，0-based 行号（对应下方歌词行号），必须在 lines[line] 中**首次出现**该词的位置（若用户粘贴的是第 N 行整句，但某词在更早的第 M 行已经出现过，优先标在首次出现的第 M 行；若该词已在「已有词条」中则跳过）。
   - surface: 字符串，必须与 lines[line] 中的实际写法逐字完全一致（包含变形、假名、全半角）。同一行内所有词条的 surface 不能互相重叠或包含。
   - lemma: 辞书形（生词本按它去重）。
   - reading: lemma 的平假名读音。
   - accent: 整数，东京标准语声调核位置（0=平板型，1=头高型，2/3…=中高/尾高型）。
   - pos: 只能是这六个之一：動詞・自動 / 動詞・他動 / 名詞 / い形 / な形 / 副詞。
   - meaning: 简洁中文释义（多个义项用中文分号；隔开）。
   - origin: 可选字段，仅片假名外来词必须填写「来源语言 源语言单词」（如 "英语 quintet"、"意大利语 vivace"），非外来词不要输出该字段；且 meaning 保持纯中文，不要剧透源词。
2. **辞书形与词形还原**：
   - 有动词词根的一律还原为原动词辞书形：活用变形/被动形/使役形（吹かれた→吹く、はためかせて→はためく、傷ついたって→傷つく）、动词连用形名词化（思い→思う、焦り→焦る、苦しみ→苦しむ）。
   - 「形容词+さ」还原为形容词（愛しさ→愛しい）。
   - 复合动词尽量合并为单个复合动词（如 燃やし尽くす、降り積もる、立ち塞がる、取り戻す）。
   - 所有サ変動詞一律按名詞存，不带「する」（如 感謝、覚悟、勝負、深呼吸、証明、決意）。
3. **汉字与假名写法（lemma）**：
   - 有汉字形式尽量写成日语标准汉字（たやす→絶やす、握りしめる→握り締める、付いてくる→付いて来る、立ちふさがる→立ち塞がる、降りしきる→降り頻る、噓→嘘）。
   - 写成汉字容易与其他读音/词义混淆的保留假名（如 ぬるい、ほどける、かけがえのない）。
   - 拟声拟态词、纯假名副词保留假名（如 そっと、やがて、ギリギリ、どれだけ）。
4. **重复词只标首次出现位置**。如果某个词（相同 lemma）已在「已有词条」中，则跳过，不要重复输出。
5. **边界词先询问（questions）**：如果某个词存在拿不准的选择（例如：动词辞书形 vs 名词、复合动词合并 vs 拆分、汉字 vs 假名），不要擅自决定，把它放到 questions 数组里，提供 2~3 个选项让用户点选（每个选项都要给出完整可用的 entry）。确定无疑的词直接放进 entries。

## 歌词（行号: 文本）
${numberedLines}

## 已有词条（跳过勿重复）
${existingList || '（无）'}

## 用户输入
${rawInput}

## 输出 JSON 格式
{
  "entries": [
    { "line": 0, "surface": "...", "lemma": "...", "reading": "...", "accent": 0, "pos": "...", "meaning": "..." }
  ],
  "questions": [
    {
      "id": "q1",
      "word": "原词",
      "question": "简短中文问题描述",
      "options": [
        { "label": "选项说明（推荐）", "entry": { "line": 0, "surface": "...", "lemma": "...", "reading": "...", "accent": 0, "pos": "...", "meaning": "..." } }
      ]
    }
  ],
  "notFound": ["仅放词表模式下在歌词中未找到的词；整句模式下不要把跳过的助词放进来"]
}`;
  }

  async function callDeepSeek(settings, prompt) {
    const model = settings.deepseekModel || DEFAULT_DEEPSEEK_MODEL;
    const payload = {
      model,
      messages: [{ role: 'user', content: prompt }],
    };
    if (model !== 'deepseek-reasoner') {
      payload.temperature = 0.1;
      payload.response_format = { type: 'json_object' };
    }
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.deepseekKey}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data.error && data.error.message) || `DeepSeek API HTTP ${res.status}`);
    }
    const text = data.choices?.[0]?.message?.content || '';
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    return JSON.parse(cleaned);
  }

  // ===== 渲染确认问题与预览 =====
  function getFinalCandidateItems() {
    if (!lastAnalysis) return [];
    const list = lastAnalysis.entries.map((entry, i) => ({ entry, source: 'entry', sourceIdx: i }));
    lastAnalysis.questions.forEach((q, qi) => {
      const chosenIdx = lastAnalysis.choices.get(q.id) ?? 0;
      const opt = q.options && q.options[chosenIdx];
      if (opt && opt.entry) list.push({ entry: opt.entry, source: 'question', sourceIdx: qi });
    });
    return list;
  }

  function getFinalCandidateEntries() {
    return getFinalCandidateItems().map(item => item.entry);
  }

  function renderQuestionsAndPreview() {
    if (!lastAnalysis) return;
    const { questions, notFound } = lastAnalysis;

    if (questions.length) {
      questionsEl.hidden = false;
      questionsEl.innerHTML = `<div class="editor-section-title">有拿不准的词，请确认：</div>` +
        questions.map((q) => {
          const selected = lastAnalysis.choices.get(q.id) ?? 0;
          return `
            <div class="editor-q-card">
              <div class="editor-q-title">${escapeHtml(q.question || q.word)}</div>
              <div class="editor-q-opts">
                ${(q.options || []).map((opt, idx) => `
                  <label class="editor-q-opt${selected === idx ? ' is-picked' : ''}">
                    <input type="radio" name="q-${escapeHtml(q.id)}" value="${idx}" ${selected === idx ? 'checked' : ''}>
                    <span>${escapeHtml(opt.label)}</span>
                  </label>
                `).join('')}
              </div>
            </div>`;
        }).join('');

      questionsEl.querySelectorAll('input[type="radio"]').forEach(radio => {
        radio.addEventListener('change', () => {
          const qid = radio.name.slice(2);
          lastAnalysis.choices.set(qid, Number(radio.value));
          renderQuestionsAndPreview();
        });
      });
    } else {
      questionsEl.hidden = true;
      questionsEl.innerHTML = '';
    }

    const mode = lastAnalysis.mode || 'word';
    const candidateItems = getFinalCandidateItems();
    const candidates = candidateItems.map(item => item.entry);
    const lines = ctx.song.lines || [];
    const validationErrs = mode === 'grammar'
      ? validateGrammar(lines, candidates)
      : validateWords(lines, sortWords(lines, [...(ctx.song.words || []), ...candidates]));

    previewEl.hidden = false;
    const notFoundHtml = notFound.length
      ? `<div class="editor-warn">歌词中未找到（已跳过）：${notFound.map(escapeHtml).join('、')}</div>`
      : '';
    const errHtml = validationErrs.length
      ? `<div class="editor-error">${validationErrs.map(escapeHtml).join('<br>')}</div>`
      : '';

    const itemsHtml = candidateItems.length
      ? candidateItems.map(({ entry: w, source, sourceIdx }) => {
          if (mode === 'grammar') {
            return `
              <div class="editor-preview-item">
                <div class="editor-preview-main">
                  <span class="editor-preview-line">L${w.line}</span>
                  <span class="editor-preview-lemma">${escapeHtml(w.pattern)}</span>
                  <button type="button" class="editor-remove-item" data-source="${source}" data-sidx="${sourceIdx}" title="移除此条">×</button>
                </div>
                <div class="editor-preview-sub">
                  原文「${escapeHtml(w.surface)}」· ${escapeHtml(w.meaning)}
                </div>
                <div class="editor-preview-sub">接续：${escapeHtml(w.formation)}</div>
                <div class="editor-preview-sub">${escapeHtml(w.explanation)}</div>
              </div>`;
          }
          return `
            <div class="editor-preview-item">
              <div class="editor-preview-main">
                <span class="editor-preview-line">L${w.line}</span>
                <span class="editor-preview-lemma">${escapeHtml(w.lemma)}</span>
                <span class="editor-preview-reading">[${escapeHtml(w.reading)}]${w.accent !== undefined && w.accent !== null && w.accent !== '' ? ` · 声调[${escapeHtml(String(w.accent))}]` : ''}</span>
                <span class="word-card-pos">${escapeHtml(w.pos)}</span>
                <button type="button" class="editor-remove-item" data-source="${source}" data-sidx="${sourceIdx}" title="移除此条">×</button>
              </div>
              <div class="editor-preview-sub">
                原文「${escapeHtml(w.surface)}」· ${escapeHtml(w.meaning)}${w.origin ? ` · 词源：${escapeHtml(w.origin)}` : ''}
              </div>
            </div>`;
        }).join('')
      : `<div class="editor-empty">没有可添加的新${mode === 'grammar' ? '语法' : '词条'}（可能已存在或未匹配到）。</div>`;

    previewEl.innerHTML = `
      <div class="editor-section-title">待写入${mode === 'grammar' ? '语法' : '词条'}（${candidates.length} 条）</div>
      ${notFoundHtml}
      ${errHtml}
      <div class="editor-preview-list">${itemsHtml}</div>
      ${candidates.length ? `
        <div class="editor-commit-row">
          <button type="button" class="btn btn-primary" id="editor-commit" ${validationErrs.length ? 'disabled' : ''}>
            确认并提交到 GitHub
          </button>
        </div>` : ''}`;

    previewEl.querySelectorAll('.editor-remove-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const source = btn.dataset.source;
        const sidx = Number(btn.dataset.sidx);
        if (source === 'entry') {
          lastAnalysis.entries.splice(sidx, 1);
        } else {
          lastAnalysis.questions.splice(sidx, 1);
        }
        renderQuestionsAndPreview();
      });
    });

    const commitBtn = document.getElementById('editor-commit');
    if (commitBtn) {
      commitBtn.addEventListener('click', handleCommit);
    }
  }

  // ===== UTF-8 Base64 工具 & GitHub Contents API =====
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function handleAnalyze() {
    if (!ctx) return;
    const settings = loadSettings();
    if (!settings.githubToken || !settings.deepseekKey) {
      settingsBox.hidden = false;
      setStatus('请先填写并保存 GitHub Token 与 DeepSeek API Key', 'error');
      return;
    }
    const raw = inputEl.value.trim();
    if (!raw) {
      setStatus(editorMode === 'grammar' ? '请输入或划选语法片段' : '请输入或划选至少一个单词', 'error');
      return;
    }

    analyzeBtn.disabled = true;
    questionsEl.hidden = true;
    previewEl.hidden = true;
    setStatus('DeepSeek 解析中…');

    try {
      const prompt = editorMode === 'grammar'
        ? buildGrammarPrompt(ctx.song, raw)
        : buildGeminiPrompt(ctx.song, raw);
      const result = await callDeepSeek(settings, prompt);
      const entries = Array.isArray(result.entries) ? result.entries : [];
      const questions = Array.isArray(result.questions) ? result.questions : [];
      const notFound = Array.isArray(result.notFound) ? result.notFound : [];
      const choices = new Map();
      questions.forEach((q, i) => {
        if (!q.id) q.id = 'q' + i;
        choices.set(q.id, 0);
      });
      lastAnalysis = { mode: editorMode, entries, questions, choices, notFound };
      setStatus('');
      renderQuestionsAndPreview();
    } catch (err) {
      setStatus('解析失败：' + err.message, 'error');
    } finally {
      analyzeBtn.disabled = false;
    }
  }

  async function handleCommit() {
    const settings = loadSettings();
    const candidates = getFinalCandidateEntries();
    if (!ctx || !candidates.length) return;
    const mode = (lastAnalysis && lastAnalysis.mode) || editorMode;

    const commitBtn = document.getElementById('editor-commit');
    if (commitBtn) commitBtn.disabled = true;
    setStatus('正在拉取最新仓库文件并提交…');

    try {
      const repo = settings.githubRepo || inferDefaultRepo();
      const filePath = `data/songs/${encodeURIComponent(ctx.id)}.json`;
      const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
      const headers = {
        Authorization: `Bearer ${settings.githubToken}`,
        Accept: 'application/vnd.github+json',
      };

      const getRes = await fetch(`${apiUrl}?ref=main`, { headers, cache: 'no-store' });
      const getData = await getRes.json().catch(() => ({}));
      if (!getRes.ok) {
        throw new Error(getData.message || `读取仓库文件失败 (HTTP ${getRes.status})`);
      }

      const remoteSong = JSON.parse(base64ToUtf8(getData.content));
      const lines = remoteSong.lines || ctx.song.lines || [];
      let toAdd = [];
      let commitMsg = '';
      let mergedGrammar = null;
      let mergedWords = null;

      if (mode === 'grammar') {
        const existingGrammar = remoteSong.grammar || [];
        const seenG = new Set(existingGrammar.map(g => `${g.line}:${g.surface}:${g.pattern}`));
        toAdd = candidates.filter(g => !seenG.has(`${g.line}:${g.surface}:${g.pattern}`));
        if (!toAdd.length) {
          setStatus('这些语法在仓库中已存在，无需重复提交', 'ok');
          return;
        }
        mergedGrammar = [...existingGrammar, ...toAdd].sort((a, b) => a.line - b.line);
        const errs = validateGrammar(lines, mergedGrammar);
        if (errs.length) throw new Error(errs.join('；'));
        remoteSong.grammar = mergedGrammar;
        const labels = toAdd.map(g => g.pattern).slice(0, 3).join('、') + (toAdd.length > 3 ? ' 等' : '');
        commitMsg = `为《${remoteSong.title}》补充语法：${labels}`;
      } else {
        const existingWords = remoteSong.words || [];
        const seenLemma = new Set(existingWords.map(w => w.lemma));
        const seenPos = new Set(existingWords.map(w => `${w.line}:${w.surface}`));
        toAdd = candidates.filter(w => !seenLemma.has(w.lemma) && !seenPos.has(`${w.line}:${w.surface}`));
        if (!toAdd.length) {
          setStatus('这些词在仓库中已存在，无需重复提交', 'ok');
          return;
        }
        mergedWords = sortWords(lines, [...existingWords, ...toAdd]);
        const errs = validateWords(lines, mergedWords);
        if (errs.length) throw new Error(errs.join('；'));
        remoteSong.words = mergedWords;
        const addedLabels = toAdd.map(w => w.lemma).slice(0, 5).join('、') + (toAdd.length > 5 ? ' 等' : '');
        commitMsg = `为《${remoteSong.title}》补充生词：${addedLabels}`;
      }

      const newContent = formatSongJson(remoteSong);
      const putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMsg,
          content: utf8ToBase64(newContent),
          sha: getData.sha,
          branch: 'main',
        }),
      });
      const putData = await putRes.json().catch(() => ({}));
      if (!putRes.ok) {
        throw new Error(putData.message || `提交失败 (HTTP ${putRes.status})`);
      }

      if (mode === 'grammar' && ctx.updateGrammar) {
        ctx.updateGrammar(mergedGrammar);
      } else if (mergedWords) {
        ctx.updateWords(mergedWords);
      }
      inputEl.value = '';
      lastAnalysis = null;
      questionsEl.hidden = true;
      previewEl.hidden = true;

      const commitUrl = putData.commit && putData.commit.html_url;
      const unitLabel = mode === 'grammar' ? '个语法' : '个生词';
      statusEl.className = 'editor-status is-ok';
      statusEl.innerHTML = commitUrl
        ? `✓ 已添加 ${toAdd.length} ${unitLabel}并推送到 GitHub（<a href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener">查看提交</a>）`
        : `✓ 已添加 ${toAdd.length} ${unitLabel}并推送到 GitHub`;
    } catch (err) {
      setStatus('提交失败：' + err.message, 'error');
      if (commitBtn) commitBtn.disabled = false;
    }
  }

  modeTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      editorMode = btn.dataset.mode;
      modeTabBtns.forEach(b => {
        const active = b.dataset.mode === editorMode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      if (editorMode === 'grammar') {
        inputLabelEl.textContent = '输入语法片段或粘贴整句歌词（AI 会生成接续、详述与例句）';
        inputEl.placeholder = '例如：溶けてく\n或粘贴整句：涙で時間が溶けてく';
        analyzeBtn.textContent = 'AI 解析语法';
      } else {
        inputLabelEl.textContent = '输入单词或粘贴整句歌词（AI 会全面拆解句中全部实词）';
        inputEl.placeholder = '例如：嵐の中で紡がれた\n或输入词表：覚悟 駆け上がる クインテット';
        analyzeBtn.textContent = 'AI 解析词条';
      }
      lastAnalysis = null;
      questionsEl.hidden = true;
      previewEl.hidden = true;
      setStatus('');
    });
  });

  analyzeBtn.addEventListener('click', handleAnalyze);
})();
