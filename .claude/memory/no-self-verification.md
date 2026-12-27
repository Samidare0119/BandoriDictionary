---
name: no-self-verification
description: 改动后不要自己跑 headless 浏览器等自检，由用户来验证
metadata:
  type: feedback
---

改完代码/功能后，不要自己运行 headless Chrome、无头截图等自检流程。

**Why:** 用户明确说过「之后你不用自己检查了，我来检查就行」——他们更愿意自己在浏览器里验证结果。

**How to apply:** 做完改动直接报告并提交/推送即可，把验证留给用户，不必再用无头浏览器自测。
