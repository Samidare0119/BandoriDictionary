// 校验歌词生词标注：每个 surface 都能在对应行定位，且分词后能逐字还原原句。
// 用法: node validate.cjs data/songs/<id>.json
const fs = require('fs');
const path = require('path');
const file = process.argv[2];
if (!file) { console.error('用法: node validate.cjs data/songs/<id>.json'); process.exit(1); }

const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const REQUIRED = ['line', 'surface', 'lemma', 'reading', 'pos', 'meaning'];

function tokenizeLine(line, words) {
  const sorted = [...words].sort((a, b) => line.indexOf(a.surface) - line.indexOf(b.surface));
  const segs = [];
  let cursor = 0;
  const errs = [];
  for (const w of sorted) {
    const idx = line.indexOf(w.surface, cursor);
    if (idx === -1) { errs.push('未找到 surface: ' + w.surface); continue; }
    if (idx > cursor) segs.push(line.slice(cursor, idx));
    segs.push(w.surface);
    cursor = idx + w.surface.length;
  }
  if (cursor < line.length) segs.push(line.slice(cursor));
  return { recon: segs.join(''), errs };
}

const byLine = new Map();
for (const w of s.words) {
  for (const k of REQUIRED) {
    if (!(k in w)) console.warn('缺少字段 ' + k + ': ' + JSON.stringify(w));
  }
  if (!byLine.has(w.line)) byLine.set(w.line, []);
  byLine.get(w.line).push(w);
}

let bad = 0;
for (let i = 0; i < s.lines.length; i++) {
  const line = s.lines[i];
  if (line.trim() === '') continue;
  const words = byLine.get(i) || [];
  const { recon, errs } = tokenizeLine(line, words);
  if (recon !== line || errs.length) {
    bad++;
    console.log('LINE ' + i + ' 失败:');
    console.log('  原文: ' + JSON.stringify(line));
    console.log('  还原: ' + JSON.stringify(recon));
    console.log('  ' + errs.join('; '));
  }
}

if (Array.isArray(s.rubyLines)) {
  if (s.rubyLines.length !== s.lines.length) {
    bad++;
    console.log('rubyLines 行数不匹配: ' + s.rubyLines.length + ' vs ' + s.lines.length);
  } else {
    for (let i = 0; i < s.lines.length; i++) {
      const plain = s.rubyLines[i].replace(/\{([^|{}]+)\|([^|{}]+)\}/g, (_, base, rt) => {
        if (!/^[\u3041-\u3096ー]+$/.test(rt)) {
          bad++;
          console.log('RUBY LINE ' + i + ' 注音非纯假名: {' + base + '|' + rt + '}');
        }
        return base;
      });
      if (plain !== s.lines[i]) {
        bad++;
        console.log('RUBY LINE ' + i + ' 与原文不一致:');
        console.log('  原文: ' + JSON.stringify(s.lines[i]));
        console.log('  还原: ' + JSON.stringify(plain));
      }
    }
  }
}

if (Array.isArray(s.grammar)) {
  const G_REQ = ['line', 'surface', 'pattern', 'meaning', 'formation', 'explanation'];
  const G_CATS = new Set(['te-form', 'verb-voice', 'verb-aux', 'ta-form', 'nai-form', 'adj-form', 'particle', 'nominal', 'other']);
  const songsDir = path.dirname(path.resolve(file));
  const otherSongsCache = new Map();
  const loadOtherSong = (songId) => {
    if (otherSongsCache.has(songId)) return otherSongsCache.get(songId);
    const p = path.join(songsDir, songId + '.json');
    const data = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    otherSongsCache.set(songId, data);
    return data;
  };

  for (const g of s.grammar) {
    for (const k of G_REQ) {
      if (g[k] === undefined || g[k] === null || g[k] === '') {
        bad++;
        console.log('GRAMMAR 缺少字段 ' + k + ': ' + JSON.stringify(g));
      }
    }
    if (g.category !== undefined && !G_CATS.has(g.category)) {
      bad++;
      console.log('GRAMMAR category 非法: ' + JSON.stringify(g.category));
    }
    if (g.resultPos !== undefined && (typeof g.resultPos !== 'string' || !g.resultPos.trim())) {
      bad++;
      console.log('GRAMMAR resultPos 必须为非空字符串: ' + JSON.stringify(g.resultPos));
    }
    if (typeof g.line === 'number' && s.lines[g.line] && !s.lines[g.line].includes(g.surface)) {
      bad++;
      console.log('GRAMMAR LINE ' + g.line + ' 未找到 surface: ' + g.surface);
    }
    if (g.match !== undefined) {
      const pats = Array.isArray(g.match) ? g.match : [g.match];
      for (const pat of pats) {
        if (typeof pat !== 'string' || !pat) {
          bad++;
          console.log('GRAMMAR match 非有效正则字符串: ' + JSON.stringify(pat));
          continue;
        }
        try {
          new RegExp(pat);
        } catch (err) {
          bad++;
          console.log('GRAMMAR match 正则语法错误: ' + pat + ' (' + err.message + ')');
        }
      }
    }
    if (g.related !== undefined) {
      if (!Array.isArray(g.related)) {
        bad++;
        console.log('GRAMMAR related 必须为数组: ' + JSON.stringify(g.related));
      } else {
        if (g.related.length > 5) {
          bad++;
          console.log('GRAMMAR related 超过上限 5 首歌: ' + g.related.length);
        }
        const seenSongs = new Set();
        for (const rel of g.related) {
          if (!rel || !rel.songId || typeof rel.line !== 'number' || !rel.surface) {
            bad++;
            console.log('GRAMMAR related 项缺少字段: ' + JSON.stringify(rel));
            continue;
          }
          if (rel.songId === s.id) {
            bad++;
            console.log('GRAMMAR related 不应包含当前歌曲本身: ' + rel.songId);
            continue;
          }
          if (seenSongs.has(rel.songId)) {
            bad++;
            console.log('GRAMMAR related 每首歌最多一句，重复 songId: ' + rel.songId);
            continue;
          }
          seenSongs.add(rel.songId);
          const other = loadOtherSong(rel.songId);
          if (!other) {
            bad++;
            console.log('GRAMMAR related 目标歌曲文件不存在: ' + rel.songId);
          } else if (!other.lines[rel.line] || !other.lines[rel.line].includes(rel.surface)) {
            bad++;
            console.log('GRAMMAR related ' + rel.songId + ' LINE ' + rel.line + ' 未找到 surface: ' + rel.surface);
          }
        }
      }
    }
  }
}

console.log('词条数 ' + s.words.length + (Array.isArray(s.grammar) ? '，语法数 ' + s.grammar.length : '') + '，' + (bad === 0 ? '全部通过 ✓' : '有 ' + bad + ' 处失败 ✗'));
process.exit(bad === 0 ? 0 : 1);
