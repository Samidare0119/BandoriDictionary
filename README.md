# Bandori 歌词日语课

用 BanG Dream! 的歌词学日语。歌词即课文，生词所在的那句歌词就是它的例句。

## 主要功能

- **唱片封面画廊首页**：按乐队筛选曲目、统计总曲目与去重生词数，卡片支持代表歌词与封面主题色联动。
- **歌词课文页**：点击高亮生词查看辞书形、假名、词性、词源、中文释义与例句；支持中译切换与专辑封面虚化背景。
- **网页端添加生词**：支持批量输入或歌词划词，调用 DeepSeek API 自动按规则解析并确认边界词，直连 GitHub 提交到 `main` 分支（API 密钥仅保存在本地浏览器 `localStorage`）。
- **背单词测验**：支持按歌曲多选词表范围与乱序练习，可输入假名、汉字或罗马音作答。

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
#    封面自动按「最小覆盖原则」选择，若同专辑封面已存在则自动复用并共享绑定主题色
node scripts/fetch-netease.mjs 1463130183 --id fire-bird --reading ファイアーバード

# 3. 重新从网易云加载已有歌曲（自动保留并重映射已标注的 words 行号；加 --cover 强制刷新封面）
node scripts/fetch-netease.mjs --reload ishizue-no-hanakanmuri
node scripts/fetch-netease.mjs --reload all --cover
```

`data/songs.json` 中的 `covers` 字段以封面图片路径为 key 绑定 `highlight` 主题色，同一专辑的多首歌会自动共享配色；每首歌还可通过 `excerpt` 手动指定首页展示的代表歌词。

## 标注格式与校验（重点：生词一律存辞书形）

```json
{ "line": 1, "surface": "変わらない", "lemma": "変わる", "reading": "かわる", "pos": "動詞・自動", "meaning": "改变；变化" }
```

| 字段 | 含义 |
| --- | --- |
| `line` | 第几行（从 0 开始，对应 `lines` 数组下标） |
| `surface` | 歌词里实际写的那个**变形**（用来在句中定位高亮） |
| `lemma` | **辞书形**（生词本按它去重） |
| `reading` | 辞书形的平假名 |
| `pos` | 词性：`動詞・自動` / `動詞・他動` / `名詞` / `い形` / `な形` / `副詞` |
| `meaning` | 中文释义 |
| `origin` | （可选，仅外来词）来源语言与源语言单词，如 `"英语 quintet"` |

`surface` 只负责「在哪高亮」，`lemma` 才是真正的词条。校验标注是否能逐字还原原句：

```bash
node scripts/validate-words.cjs data/songs/<id>.json
```
