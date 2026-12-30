// 校验歌词生词标注：每个 surface 都能在对应行定位，且分词后能逐字还原原句。
// 用法: node validate.cjs data/songs/<id>.json
const fs = require('fs');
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

console.log('词条数 ' + s.words.length + '，' + (bad === 0 ? '全部通过 ✓' : '有 ' + bad + ' 行失败 ✗'));
process.exit(bad === 0 ? 0 : 1);
