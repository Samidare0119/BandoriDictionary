# Bandori 歌词日语课

用 BanG Dream! 的歌词学日语。歌词即课文，生词所在的那句歌词就是它的例句。

## 本地预览

页面通过 fetch 读取 JSON，直接用 `file://` 打开会被浏览器拦截，任选一种：

- VSCode 装 **Live Server** 插件，右键 `index.html` → Open with Live Server
- 或命令行：`python -m http.server 8000`，再打开 http://localhost:8000

部署到 GitHub Pages / Netlify / Vercel 后无需本地服务器。

## 添加一首歌

推荐使用内置脚本直接从网易云音乐接口拉取日文原词、逐行中文译文和专辑封面（无需额外依赖，Node 18+ 即可运行）：

```bash
# 1. 搜索网易云歌曲 ID
node scripts/fetch-netease.mjs --search "FIRE BIRD Roselia"

# 2. 按网易云 ID 或链接抓取并写入 data/songs/<id>.json（自动同步 data/songs.json 与封面）
#    封面自动按「最小覆盖原则」选择：优先用收录该曲的 Single / 曲数最少的单曲封面，没有再退回大专辑封面；若单曲版缺歌词则自动从大专辑版补全歌词
node scripts/fetch-netease.mjs 1463130183 --id fire-bird --reading ファイアーバード

# 3. 重新从网易云加载已有歌曲（自动保留并重映射已标注的 words 行号；加 --cover 强制刷新封面）
node scripts/fetch-netease.mjs --reload ishizue-no-hanakanmuri
node scripts/fetch-netease.mjs --reload all --cover
```

也可以手动维护：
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
