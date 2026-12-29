# 专辑封面

把专辑封面图片放到这个文件夹，建议文件名用歌曲 id（如 `ishizue-no-hanakanmuri.jpg`），
然后在 `data/songs.json` 对应歌曲里填 `"cover": "assets/covers/<文件名>"`。

图片会用于：
- 歌曲列表的封面展示
- 歌词页的虚化背景
- 绑定该专辑封面的生词高亮主题色（在 `data/songs.json` 的 `covers` 字段中以封面图片路径为 key 配置 `highlight`）

封面默认由 `scripts/fetch-netease.mjs` 从网易云按「最小覆盖原则」自动下载：优先采用收录该曲的 Single / 曲数最少的单曲封面，没有再使用大专辑封面；若同专辑（相同网易云 `albumId`）的封面已存在，则自动复用同一张封面并共享已绑定的主题色。
