#!/usr/bin/env node
// 从网易云音乐接口拉取歌词（日文原词 + 中文译文）与歌曲信息，写入 data/songs/<id>.json 并同步 data/songs.json。
//
// 用法：
//   搜索歌曲：
//     node scripts/fetch-netease.mjs --search "礎の花冠 Roselia"
//   按网易云 ID 或链接抓取/更新单曲：
//     node scripts/fetch-netease.mjs 2646952059 --id ishizue-no-hanakanmuri
//     node scripts/fetch-netease.mjs "https://music.163.com/#/song?id=2646952059" --id ishizue-no-hanakanmuri --reading いしずえのはなかんむり
//   重新加载已有歌曲（使用 JSON 中的 neteaseId，若无则按歌名+乐队自动搜索）：
//     node scripts/fetch-netease.mjs --reload ishizue-no-hanakanmuri
//     node scripts/fetch-netease.mjs --reload all
//
// 可选参数：
//   --id <slug>        保存为 data/songs/<slug>.json（新增歌曲时必填，或自动用 netease-<id>）
//   --band <name>      覆盖乐队/歌手名
//   --reading <kana>   歌曲标题假名读音
//   --title <title>    覆盖歌曲标题
//   --gap <seconds>    两句歌词间隔达到多少秒时插入空行分段（默认 12，设为 0 不插空行）
//   --cover            强制从网易云下载/覆盖专辑封面到 assets/covers/<id>.jpg

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SONGS_INDEX_PATH = path.join(ROOT, 'data', 'songs.json');
const SONGS_DIR = path.join(ROOT, 'data', 'songs');
const COVERS_DIR = path.join(ROOT, 'assets', 'covers');

const NETEASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Referer': 'https://music.163.com/',
};

// 过滤网易云歌词开头的制作人员信息行
const CREDIT_LINE_RE = /^(?:作[词詞]|作[曲曲]|编[曲曲]|編[曲曲]|[词詞]|曲|演唱|歌手|原唱|翻唱|制作人|製作人|监制|監製|出品|吉他|贝斯|貝斯|鼓|键盘|鍵盤|和声|和聲|弦乐|弦樂|录音|錄音|混音|母带|母帶|翻译|翻譯|歌词|歌詞|Lyrics|Lyricist|Composed|Composer|Arranged|Arranger|Vocal|Music|Producer|Guitar|Bass|Drums|Keyboard)\s*[:：]/i;

function parseArgs(argv) {
  const opts = { gap: 12, forceCover: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--search' || a === '-s') opts.search = argv[++i];
    else if (a === '--reload' || a === '-r') opts.reload = argv[++i];
    else if (a === '--id') opts.id = argv[++i];
    else if (a === '--band') opts.band = argv[++i];
    else if (a === '--reading') opts.reading = argv[++i];
    else if (a === '--title') opts.title = argv[++i];
    else if (a === '--gap') opts.gap = Number(argv[++i]);
    else if (a === '--cover') opts.forceCover = true;
    else positional.push(a);
  }
  opts.target = positional[0];
  return opts;
}

function printUsage() {
  console.log(`用法:
  node scripts/fetch-netease.mjs --search "<歌名 乐队>"
  node scripts/fetch-netease.mjs <网易云ID或链接> --id <slug> [--reading <假名>] [--band <乐队>] [--gap 12] [--cover]
  node scripts/fetch-netease.mjs --reload <slug|all> [--gap 12] [--cover]`);
}

function extractNeteaseId(input) {
  if (!input) return null;
  const str = String(input).trim();
  if (/^\d+$/.test(str)) return Number(str);
  const m = str.match(/[?&]id=(\d+)/);
  return m ? Number(m[1]) : null;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...NETEASE_HEADERS, ...(options.headers || {}) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function searchSongs(keyword, limit = 10) {
  const body = new URLSearchParams({ s: keyword, type: '1', limit: String(limit) });
  const data = await fetchJson('https://music.163.com/api/cloudsearch/pc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  return (data.result && data.result.songs) || [];
}

function normalizeSongKey(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s\u3000]+/g, ' ');
}

function mapSongDetail(song) {
  const al = song.album || {};
  return {
    neteaseId: song.id,
    title: song.name,
    artists: (song.artists || []).map(a => a.name),
    band: (song.artists || []).map(a => a.name).join(' / '),
    album: {
      id: al.id || 0,
      name: al.name || '',
      type: al.type || '',
      subType: al.subType || '',
      size: Number(al.size) || 0,
      publishTime: Number(al.publishTime) || 0,
      picUrl: al.picUrl || '',
    },
  };
}

async function fetchSongDetails(neteaseIds) {
  const uniqueIds = [...new Set(neteaseIds.map(Number).filter(Boolean))];
  if (!uniqueIds.length) return [];
  const idsParam = encodeURIComponent(`[${uniqueIds.join(',')}]`);
  const url = `https://music.163.com/api/song/detail/?ids=${idsParam}`;
  const data = await fetchJson(url);
  return (data.songs || []).map(mapSongDetail);
}

async function fetchSongDetail(neteaseId) {
  const list = await fetchSongDetails([neteaseId]);
  if (!list.length) throw new Error(`未找到网易云歌曲 ID=${neteaseId}`);
  return list[0];
}

// 查找网易云上同一首歌（同名同乐队）的所有收录版本，用于“最小覆盖原则”选封面与歌词兜底
async function findSameSongReleases(baseDetail) {
  const query = [baseDetail.title, baseDetail.band].filter(Boolean).join(' ');
  const hits = await searchSongs(query, 20).catch(() => []);
  const targetTitle = normalizeSongKey(baseDetail.title);
  const targetArtists = new Set(baseDetail.artists.map(normalizeSongKey));

  const candidateIds = [baseDetail.neteaseId];
  for (const h of hits) {
    if (normalizeSongKey(h.name) !== targetTitle) continue;
    const hitArtists = (h.ar || []).map(a => normalizeSongKey(a.name));
    const artistMatched = !targetArtists.size || hitArtists.some(a => targetArtists.has(a));
    if (artistMatched) candidateIds.push(h.id);
  }

  const details = await fetchSongDetails(candidateIds);
  return details.length ? details : [baseDetail];
}

// 最小覆盖原则：优先选 Single / 收录曲数最少的专辑封面，其次按单曲类型、专辑同名、发行更早排序
function pickMinimalCoverRelease(releases, title) {
  const withCover = releases.filter(r => r.album && r.album.picUrl);
  if (!withCover.length) return null;

  const isLiveOrInst = (r) => /live|演唱会|instrumental|伴奏/i.test(`${r.album.name} ${r.album.subType}`);
  const studioPool = withCover.filter(r => !isLiveOrInst(r));
  const pool = studioPool.length ? studioPool : withCover;

  const normTitle = normalizeSongKey(title);
  const isSingleType = (r) => /single|ep/i.test(r.album.type);
  const sizeOf = (r) => (r.album.size > 0 ? r.album.size : Infinity);
  const nameMatchesTitle = (r) => normalizeSongKey(r.album.name).includes(normTitle);

  return [...pool].sort((a, b) => {
    const sizeDiff = sizeOf(a) - sizeOf(b);
    if (sizeDiff !== 0) return sizeDiff;
    const singleDiff = Number(isSingleType(b)) - Number(isSingleType(a));
    if (singleDiff !== 0) return singleDiff;
    const titleDiff = Number(nameMatchesTitle(b)) - Number(nameMatchesTitle(a));
    if (titleDiff !== 0) return titleDiff;
    return (a.album.publishTime || Infinity) - (b.album.publishTime || Infinity);
  })[0];
}

async function fetchSongLyricRaw(neteaseId) {
  const url = `https://music.163.com/api/song/lyric?id=${neteaseId}&lv=1&tv=1`;
  const data = await fetchJson(url);
  return {
    neteaseId,
    lrc: (data.lrc && data.lrc.lyric) || '',
    tlyric: (data.tlyric && data.tlyric.lyric) || '',
  };
}

// 拉取歌词：若目标版本缺原词（例如单曲版无 LRC），自动从同一首歌的其他版本补全
async function fetchBestLyric(primaryId, releases) {
  const primary = await fetchSongLyricRaw(primaryId);
  if (primary.lrc.trim() && primary.tlyric.trim()) return primary;

  const candidates = [primary];
  for (const r of releases) {
    if (r.neteaseId === primaryId) continue;
    const alt = await fetchSongLyricRaw(r.neteaseId).catch(() => null);
    if (alt) candidates.push(alt);
    if (alt && alt.lrc.trim() && alt.tlyric.trim()) break;
  }

  const best = candidates.find(c => c.lrc.trim() && c.tlyric.trim())
    || candidates.find(c => c.lrc.trim());
  if (!best) throw new Error(`网易云歌曲 ID=${primaryId} 及其他收录版本均没有歌词`);
  return best;
}

// 解析 LRC 文本为 [{ ms, text }]，支持单行多时间戳
function parseLrc(lrcText) {
  const entries = [];
  if (!lrcText) return entries;
  const lines = lrcText.split(/\r?\n/);
  const tagRe = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const timestamps = [];
    let match;
    tagRe.lastIndex = 0;
    while ((match = tagRe.exec(rawLine)) !== null) {
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const frac = match[3] || '0';
      const ms = frac.length === 1 ? Number(frac) * 100
        : frac.length === 2 ? Number(frac) * 10
        : Number(frac.slice(0, 3));
      timestamps.push((min * 60 + sec) * 1000 + ms);
    }
    if (!timestamps.length) continue;
    const text = rawLine.replace(tagRe, '').trim();
    for (const ms of timestamps) {
      entries.push({ ms, text });
    }
  }
  entries.sort((a, b) => a.ms - b.ms);
  return entries;
}

// 按时间戳对齐日文原词与中文译文，并按间隔插入分段空行
function alignLyrics(lrcText, tlyricText, gapSeconds = 12) {
  const origEntries = parseLrc(lrcText).filter(e => e.text !== '' && !CREDIT_LINE_RE.test(e.text));
  const transEntries = parseLrc(tlyricText).filter(e => !CREDIT_LINE_RE.test(e.text));

  // 建立译文时间戳索引，允许 50ms 内微差匹配
  const transByMs = new Map();
  for (const t of transEntries) {
    if (!transByMs.has(t.ms) || (t.text && !transByMs.get(t.ms))) {
      transByMs.set(t.ms, t.text);
    }
  }

  function findTranslation(ms) {
    if (transByMs.has(ms)) return transByMs.get(ms);
    let best = '';
    let bestDiff = 51;
    for (const t of transEntries) {
      const diff = Math.abs(t.ms - ms);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = t.text;
      }
    }
    return best;
  }

  const lines = [];
  const translations = [];
  const gapMs = gapSeconds > 0 ? gapSeconds * 1000 : Infinity;

  for (let i = 0; i < origEntries.length; i++) {
    const cur = origEntries[i];
    if (i > 0 && cur.ms - origEntries[i - 1].ms >= gapMs) {
      lines.push('');
      translations.push('');
    }
    lines.push(cur.text);
    translations.push(findTranslation(cur.ms));
  }

  return { lines, translations };
}

function normalizeForMatch(s) {
  return String(s || '')
    .replace(/[（(]/g, '(')
    .replace(/[）)]/g, ')')
    .replace(/[\s\u3000]+/g, '');
}

// 重新加载已有歌曲时，将原有 words 的 line 下标自动映射到新歌词行
function remapWords(existing, newLines) {
  const oldLines = existing.lines || [];
  const oldWords = existing.words || [];
  if (!oldWords.length) return { words: [], missing: [] };

  const remapped = [];
  const missing = [];

  for (const w of oldWords) {
    const oldText = oldLines[w.line] || '';
    const oldNorm = normalizeForMatch(oldText);

    // 1. 优先匹配“规范化句文本相同且包含 surface”的新行
    const sameLineCandidates = [];
    for (let i = 0; i < newLines.length; i++) {
      if (normalizeForMatch(newLines[i]) === oldNorm && newLines[i].includes(w.surface)) {
        sameLineCandidates.push(i);
      }
    }

    let targetLine = -1;
    if (sameLineCandidates.length === 1) {
      targetLine = sameLineCandidates[0];
    } else if (sameLineCandidates.length > 1) {
      // 同句重复多次（如副歌）时，按在旧歌词中第几次出现来对应
      let oldOccurrence = 0;
      for (let i = 0; i < w.line; i++) {
        if (normalizeForMatch(oldLines[i]) === oldNorm) oldOccurrence++;
      }
      targetLine = sameLineCandidates[Math.min(oldOccurrence, sameLineCandidates.length - 1)];
    } else {
      // 2. 退而求其次：找包含 surface 且最接近原行号的行
      let bestDist = Infinity;
      for (let i = 0; i < newLines.length; i++) {
        if (newLines[i].includes(w.surface)) {
          const dist = Math.abs(i - w.line);
          if (dist < bestDist) {
            bestDist = dist;
            targetLine = i;
          }
        }
      }
    }

    if (targetLine === -1) {
      missing.push(w);
      remapped.push({ ...w });
    } else {
      remapped.push({ ...w, line: targetLine });
    }
  }

  return { words: remapped, missing };
}

// 保持本项目约定格式：words 数组一行一个词条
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
    ? '[\n' + arr.map(w => '    { ' + Object.entries(w).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }').join(',\n') + '\n  ]'
    : '[]';

  fields.push(`  "lines": ${formatStrArr(song.lines)}`);
  if (Array.isArray(song.rubyLines) && song.rubyLines.length) {
    fields.push(`  "rubyLines": ${formatStrArr(song.rubyLines)}`);
  }
  fields.push(`  "translations": ${formatStrArr(song.translations)}`);
  fields.push(`  "words": ${formatWordsArr(song.words)}`);
  if (Array.isArray(song.grammar) && song.grammar.length) {
    fields.push(`  "grammar": ${JSON.stringify(song.grammar, null, 2).replace(/\n/g, '\n  ')}`);
  }

  return '{\n' + fields.join(',\n') + '\n}\n';
}

async function downloadCover(picUrl, slug, targetRelPath = null) {
  if (!picUrl) return null;
  fs.mkdirSync(COVERS_DIR, { recursive: true });
  const extMatch = picUrl.match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const relPath = targetRelPath || `assets/covers/${slug}.${ext}`;
  const absPath = path.join(ROOT, relPath);
  const res = await fetch(picUrl, { headers: NETEASE_HEADERS });
  if (!res.ok) throw new Error(`下载封面失败: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(absPath, buf);
  return relPath;
}

function findReusableCover(coversMap, albumId) {
  if (!albumId || !coversMap) return null;
  for (const [relPath, info] of Object.entries(coversMap)) {
    if (info && Number(info.albumId) === Number(albumId) && fs.existsSync(path.join(ROOT, relPath))) {
      return relPath;
    }
  }
  return null;
}

function updateSongsIndex(entry, coverMeta = null) {
  const idx = fs.existsSync(SONGS_INDEX_PATH)
    ? JSON.parse(fs.readFileSync(SONGS_INDEX_PATH, 'utf8'))
    : { covers: {}, songs: [] };
  const covers = { ...(idx.covers || {}) };
  if (coverMeta && coverMeta.path) {
    const prevCover = covers[coverMeta.path] || {};
    covers[coverMeta.path] = {
      ...prevCover,
      ...(coverMeta.album ? { album: coverMeta.album } : {}),
      ...(coverMeta.albumId ? { albumId: coverMeta.albumId } : {}),
    };
  }

  const songs = idx.songs || [];
  const existingIdx = songs.findIndex(s => s.id === entry.id);
  if (existingIdx >= 0) {
    const prev = songs[existingIdx];
    songs[existingIdx] = {
      ...prev,
      title: entry.title || prev.title,
      band: entry.band || prev.band,
      reading: entry.reading !== undefined && entry.reading !== '' ? entry.reading : (prev.reading || ''),
      ...(entry.cover ? { cover: entry.cover } : prev.cover ? { cover: prev.cover } : {}),
    };
  } else {
    const next = {
      id: entry.id,
      title: entry.title,
      band: entry.band,
      reading: entry.reading || '',
    };
    if (entry.cover) next.cover = entry.cover;
    songs.push(next);
  }
  fs.writeFileSync(SONGS_INDEX_PATH, JSON.stringify({ covers, songs }, null, 2) + '\n', 'utf8');
}

async function syncSong({ neteaseId, slug, band, reading, title, gap, forceCover }) {
  const songPath = path.join(SONGS_DIR, `${slug}.json`);
  const existing = fs.existsSync(songPath)
    ? JSON.parse(fs.readFileSync(songPath, 'utf8'))
    : null;

  const detail = await fetchSongDetail(neteaseId);
  const releases = await findSameSongReleases(detail);
  const lyric = await fetchBestLyric(neteaseId, releases);
  const coverRelease = pickMinimalCoverRelease(releases, detail.title) || detail;

  const { lines, translations } = alignLyrics(lyric.lrc, lyric.tlyric, gap);
  const { words, missing } = existing ? remapWords(existing, lines) : { words: [], missing: [] };

  const songData = {
    id: slug,
    title: title || detail.title,
    band: band || (existing && existing.band) || detail.band,
    reading: reading !== undefined ? reading : ((existing && existing.reading) || ''),
    neteaseId: lyric.neteaseId,
    lines,
    ...(existing && Array.isArray(existing.rubyLines) && existing.rubyLines.length === lines.length ? { rubyLines: existing.rubyLines } : {}),
    translations,
    words,
    ...(existing && Array.isArray(existing.grammar) && existing.grammar.length ? { grammar: existing.grammar } : {}),
  };

  fs.mkdirSync(SONGS_DIR, { recursive: true });
  fs.writeFileSync(songPath, formatSongJson(songData), 'utf8');

  // 封面：按“最小覆盖原则”匹配专辑；若同专辑封面已存在则直接复用（同时继承绑定的主题色）
  let coverRel = null;
  const idxData = fs.existsSync(SONGS_INDEX_PATH)
    ? JSON.parse(fs.readFileSync(SONGS_INDEX_PATH, 'utf8'))
    : { covers: {}, songs: [] };
  const idxEntry = (idxData.songs || []).find(s => s.id === slug);
  const hasLocalCover = idxEntry && idxEntry.cover && fs.existsSync(path.join(ROOT, idxEntry.cover));
  const coverAlbum = coverRelease.album || {};
  const reusableCover = findReusableCover(idxData.covers, coverAlbum.id);

  if (reusableCover && !forceCover) {
    coverRel = reusableCover;
    console.log(`复用已有专辑封面: ${coverRel}（《${coverAlbum.name || '未知专辑'}》，共享绑定主题色）`);
  } else if ((forceCover || !hasLocalCover) && coverAlbum.picUrl) {
    coverRel = await downloadCover(coverAlbum.picUrl, slug, reusableCover);
    const albumDesc = `${coverAlbum.name || '未知专辑'}，${coverAlbum.type || '未知类型'}，共 ${coverAlbum.size || '?'} 首`;
    console.log(`已下载封面: ${coverRel}（最小覆盖 → 《${albumDesc}》）`);
  } else if (hasLocalCover) {
    coverRel = idxEntry.cover;
  }

  updateSongsIndex({
    id: slug,
    title: songData.title,
    band: songData.band,
    reading: songData.reading,
    cover: coverRel,
  }, coverRel ? {
    path: coverRel,
    album: coverAlbum.name || '',
    albumId: coverAlbum.id || 0,
  } : null);

  const translatedCount = translations.filter(Boolean).length;
  const lyricCount = lines.filter(l => l.trim() !== '').length;
  console.log(`已写入 data/songs/${slug}.json（歌词 ID: ${lyric.neteaseId}）`);
  console.log(`  曲名: ${songData.title} · 乐队: ${songData.band}`);
  console.log(`  歌词行数: ${lyricCount}（含空行共 ${lines.length} 行），中文译文: ${translatedCount} 行`);
  if (existing && (existing.words || []).length) {
    console.log(`  生词映射: 保留 ${words.length} 条` + (missing.length ? `，有 ${missing.length} 条未匹配到原词` : '，全部匹配 ✓'));
    for (const m of missing) {
      console.warn(`  [警告] 未找到生词「${m.surface}」(原第 ${m.line} 行)`);
    }
  }
}

async function resolveReloadId(slug) {
  const songPath = path.join(SONGS_DIR, `${slug}.json`);
  if (!fs.existsSync(songPath)) throw new Error(`找不到歌曲文件: data/songs/${slug}.json`);
  const existing = JSON.parse(fs.readFileSync(songPath, 'utf8'));
  if (existing.neteaseId) return existing.neteaseId;
  const query = [existing.title, existing.band].filter(Boolean).join(' ');
  const results = await searchSongs(query, 5);
  if (!results.length) throw new Error(`网易云搜索不到「${query}」`);
  return results[0].id;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.search && !opts.reload && !opts.target)) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  if (opts.search) {
    const songs = await searchSongs(opts.search, 10);
    if (!songs.length) {
      console.log('未找到匹配歌曲。');
      return;
    }
    for (const s of songs) {
      const artists = (s.ar || []).map(a => a.name).join(' / ');
      const album = s.al ? s.al.name : '';
      console.log(`${String(s.id).padEnd(12)} ${s.name} — ${artists}${album ? ` (${album})` : ''}`);
    }
    return;
  }

  if (opts.reload) {
    const slugs = opts.reload === 'all'
      ? (JSON.parse(fs.readFileSync(SONGS_INDEX_PATH, 'utf8')).songs || []).map(s => s.id)
      : [opts.reload];
    for (const slug of slugs) {
      const neteaseId = await resolveReloadId(slug);
      await syncSong({
        neteaseId,
        slug,
        band: opts.band,
        reading: opts.reading,
        title: opts.title,
        gap: opts.gap,
        forceCover: opts.forceCover,
      });
    }
    return;
  }

  const neteaseId = extractNeteaseId(opts.target);
  if (!neteaseId) {
    throw new Error(`无法解析网易云歌曲 ID: ${opts.target}（请传数字 ID、歌曲链接，或使用 --search 搜索）`);
  }
  const slug = opts.id || `netease-${neteaseId}`;
  await syncSong({
    neteaseId,
    slug,
    band: opts.band,
    reading: opts.reading,
    title: opts.title,
    gap: opts.gap,
    forceCover: opts.forceCover,
  });
}

main().catch((err) => {
  console.error('失败:', err.message);
  process.exit(1);
});
