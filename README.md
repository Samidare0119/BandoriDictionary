# Bandori 歌词日语课

用 BanG Dream! 的歌词学日语。歌词即课文，生词所在的那句歌词就是它的例句。

## 本地预览

页面通过 fetch 读取 JSON，直接用 `file://` 打开会被浏览器拦截，任选一种：

- VSCode 装 **Live Server** 插件，右键 `index.html` → Open with Live Server
- 或命令行：`python -m http.server 8000`，再打开 http://localhost:8000

部署到 GitHub Pages / Netlify / Vercel 后无需本地服务器。

## 添加一首歌

1. 在 `data/songs.json` 的 `songs` 数组加一条（`id`、`title`、`band`、`reading`）
2. 新建 `data/songs/<id>.json`，格式照抄 `data/songs/ishizue-no-hanakanmuri.json`

## 标注格式（重点：生词一律存辞书形）

```json
{ "line": 1, "surface": "変わらない", "lemma": "変わる", "reading": "かわる", "pos": "動詞・自動", "meaning": "改变；变化" }
```

| 字段 | 含义 |
| --- | --- |
| `line` | 第几行（从 0 开始，对应 `lines` 数组下标） |
| `surface` | 歌词里实际写的那个**变形**（用来在句中定位高亮） |
| `lemma` | **辞书形**（生词本将来按它去重） |
| `reading` | 辞书形的假名 |
| `pos` | 词性：`動詞・自動` / `動詞・他動` / `名詞` / `い形` / `な形` / `副詞` |
| `meaning` | 中文释义 |

`surface` 只负责「在哪高亮」，`lemma` 才是真正的词条。同一个动词在不同歌里的变形（変わらない / 変わって / 変われば…）都归到 `変わる` 这一条。
