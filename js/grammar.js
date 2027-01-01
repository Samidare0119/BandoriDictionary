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

  // 按语法结构相似性分组与排序（优先使用条目显式 category，缺省时按句型与接续自动归类）
  const GRAMMAR_GROUPS = [
    { id: 'te-form', label: 'て形衍生', desc: '接在动词て形后的补助、条件与禁止等句型' },
    { id: 'verb-voice', label: '动词活用与态', desc: '使役、被动、可能、意向、命令、假定等活用形态' },
    { id: 'verb-aux', label: 'ます形衍生', desc: '接在动词ます形（去ます）后的样态、愿望、复合与伴随表达' },
    { id: 'ta-form', label: 'た形衍生', desc: '基于た形构成的列举、条件与经历句型' },
    { id: 'nai-form', label: 'ない形衍生', desc: '基于ない形构成的否定请求、义务与条件句型' },
    { id: 'adj-form', label: '形容词语法', desc: 'い形容词与な形容词的副词化、中顿、条件、让步、名词化等语法' },
    { id: 'particle', label: '助词与副助词', desc: '限定、比较、程度、转折等助词与副助词用法' },
    { id: 'nominal', label: '形式名词与句尾', desc: '由形式名词或句尾助动词构成的说明、推量与目的句型' },
    { id: 'other', label: '其他句型', desc: '其他常用惯用表达与句型' },
  ];
  const GROUP_ORDER = new Map(GRAMMAR_GROUPS.map((g, idx) => [g.id, idx]));
  const GROUP_MAP = new Map(GRAMMAR_GROUPS.map(g => [g.id, g]));

  function classifyGrammar(g) {
    if (g.category && GROUP_MAP.has(g.category)) return g.category;
    const pat = g.pattern || '';
    const form = g.formation || '';

    // 1. 优先依据句型名称本身判断
    if (/^[〜～~]?[てで]|〜て|〜で|ちゃいけない|じゃいけない|〜ても|〜たって/.test(pat)) {
      return 'te-form';
    }
    if (/使役|被动|受身|可能形|意向形|命令形|假定形|ば形|〜せる|〜させる|〜れる|〜られる|〜ずに/.test(pat)) {
      return 'verb-voice';
    }
    if (/〜たり|〜たら|〜たばかり|〜たこと/.test(pat)) {
      return 'ta-form';
    }
    if (/〜ないで|〜なければ|〜なきゃ|〜なくて|〜なくても/.test(pat)) {
      return 'nai-form';
    }
    if (/〜たい|〜たがる|〜すぎる|〜やすい|〜にくい|〜ながら|〜そう|〜始める|〜続ける|〜終わる/.test(pat)) {
      return 'verb-aux';
    }
    if (/形容词|副词化|〜く\s*\/\s*〜に|〜くて|〜くても|〜くたって|〜ければ|〜くなる|〜になる|〜さ/.test(pat)) {
      return 'adj-form';
    }
    if (/だけ|より|しか|ばかり|ほど|くらい|ぐらい|こそ|さえ|すら|のに|ので|なんて|なんか|助词/.test(pat)) {
      return 'particle';
    }
    if (/〜のだ|〜んだ|〜こと|〜もの|〜ため|〜よう|〜はず|〜わけ|〜つもり|〜まま|〜らしい|〜みたい/.test(pat)) {
      return 'nominal';
    }

    // 2. 句型名不足以判断时，再依据接续开头补充判断
    if (/^(?:动词)?て形/.test(form)) return 'te-form';
    if (/^(?:动词)?た形/.test(form)) return 'ta-form';
    if (/^(?:动词)?ない形/.test(form)) return 'nai-form';
    if (/^(?:动词)?(?:ます形|连用形)/.test(form)) return 'verb-aux';
    if (/^(?:い形|な形|形容词)/.test(form)) return 'adj-form';
    if (/助词|副助词|格助词/.test(form)) return 'particle';
    if (/形式名词/.test(form)) return 'nominal';
    return 'other';
  }

  function normSortKey(pattern) {
    return (pattern || '').replace(/^[〜～~\s]+/, '');
  }

  for (const entry of allEntries) {
    entry.groupId = classifyGrammar(entry);
    entry.groupLabel = GROUP_MAP.get(entry.groupId).label;
    entry.uid = `${entry.songId}:${entry.line}:${entry.surface}:${entry.pattern}`;
  }

  allEntries.sort((a, b) => {
    const ga = GROUP_ORDER.get(a.groupId) ?? 99;
    const gb = GROUP_ORDER.get(b.groupId) ?? 99;
    if (ga !== gb) return ga - gb;
    const cmp = normSortKey(a.pattern).localeCompare(normSortKey(b.pattern), 'ja');
    if (cmp !== 0) return cmp;
    return (a.songTitle || '').localeCompare(b.songTitle || '', 'ja');
  });

  let activeSong = 'ALL';
  const expandedKeys = new Set();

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

  function renderCard(g) {
    const h = g.highlight || {};
    const styleVars = [
      h.color ? `--word-color:${h.color}` : '',
      h.underline ? `--word-underline:${h.underline}` : '',
      h.soft ? `--word-soft:${h.soft}` : '',
      h.mark ? `--mark:${h.mark}` : '',
    ].filter(Boolean).join(';');
    const styleAttr = styleVars ? ` style="${styleVars}"` : '';
    const isOpen = expandedKeys.has(g.uid);

    return `
      <article class="grammar-card"${styleAttr}>
        <div class="grammar-card-head">
          <h3 class="grammar-card-pattern">${escapeHtml(g.pattern)}</h3>
          <a class="grammar-song-link" href="song.html?id=${encodeURIComponent(g.songId)}">《${escapeHtml(g.songTitle)}》</a>
        </div>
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
        <div class="grammar-card-actions">
          <button type="button" class="grammar-detail-toggle" data-uid="${escapeHtml(g.uid)}" aria-expanded="${isOpen ? 'true' : 'false'}">
            <span class="grammar-detail-toggle-text">${isOpen ? '收起详细内容' : '展开详细内容'}</span>
            <span class="grammar-detail-arrow" aria-hidden="true">▾</span>
          </button>
        </div>
        <div class="grammar-details"${isOpen ? '' : ' hidden'}>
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
        </div>
      </article>`;
  }

  function renderList() {
    const q = (searchEl.value || '').trim().toLowerCase();
    const filtered = allEntries.filter(g => {
      if (activeSong !== 'ALL' && g.songId !== activeSong) return false;
      if (!q) return true;
      return (g.pattern || '').toLowerCase().includes(q)
        || (g.meaning || '').toLowerCase().includes(q)
        || (g.formation || '').toLowerCase().includes(q)
        || (g.resultPos || '').toLowerCase().includes(q)
        || (g.explanation || '').toLowerCase().includes(q)
        || (g.surface || '').toLowerCase().includes(q)
        || (g.lineText || '').toLowerCase().includes(q)
        || (g.groupLabel || '').toLowerCase().includes(q)
        || (g.relatedExamples || []).some(r =>
          (r.lineText || '').toLowerCase().includes(q)
          || (r.songTitle || '').toLowerCase().includes(q)
        );
    });

    if (!filtered.length) {
      countEl.textContent = '共 0 个语法点';
      listEl.innerHTML = '<p class="empty">没有匹配的语法点。</p>';
      return;
    }

    const grouped = new Map();
    for (const g of filtered) {
      if (!grouped.has(g.groupId)) grouped.set(g.groupId, []);
      grouped.get(g.groupId).push(g);
    }

    countEl.textContent = `共 ${filtered.length} 个语法点 · 按结构分为 ${grouped.size} 类`;

    listEl.innerHTML = GRAMMAR_GROUPS
      .filter(grp => grouped.has(grp.id))
      .map(grp => {
        const items = grouped.get(grp.id);
        return `
          <section class="grammar-group" data-group="${escapeHtml(grp.id)}">
            <div class="grammar-group-head">
              <h2 class="grammar-group-title">${escapeHtml(grp.label)}</h2>
              <span class="grammar-group-count">${items.length}</span>
            </div>
            <div class="grammar-group-cards">
              ${items.map(renderCard).join('')}
            </div>
          </section>`;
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

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.grammar-detail-toggle');
    if (!btn) return;
    const uid = btn.dataset.uid;
    const card = btn.closest('.grammar-card');
    const details = card && card.querySelector('.grammar-details');
    if (!details) return;
    const willOpen = details.hidden;
    if (willOpen) {
      expandedKeys.add(uid);
    } else {
      expandedKeys.delete(uid);
    }
    details.hidden = !willOpen;
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const labelEl = btn.querySelector('.grammar-detail-toggle-text');
    if (labelEl) labelEl.textContent = willOpen ? '收起详细内容' : '展开详细内容';
  });

  renderSongPills();
  renderList();
})();
