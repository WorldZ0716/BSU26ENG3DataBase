# 班级资料库 · 2026 秋（静态版）

北京体育大学 2026 秋季学期课程资料的纯静态查询站：公告、作业、考试、资料、课堂记录，
以及 93 个课件的逐页幻灯片（共 5906 页）。

- 纯前端：没有任何后端接口，所有筛选、搜索都在浏览器里完成
- 数据：`data/*.json`（约 200 KB）
- 课件：`slides/<课件>/<页>.webp`（900px 宽，按页懒加载）
- 「下载 PDF」按钮不提供整本下载，逐页看图即可；「在雨课堂打开」跳回原站

## 本地预览

```bash
python -m http.server 8080
# 打开 http://127.0.0.1:8080
```

直接双击 `index.html` 不行（`fetch` 读本地 JSON 会被 CORS 拦），必须走 http。

## 部署

推到 GitHub，仓库 Settings → Pages → Source 选 `main` 分支 `/ (root)` 即可。
仓库根目录已有 `.nojekyll`，避免 GitHub 用 Jekyll 处理静态文件。

更新内容：在本地 `classlib/` 里重新跑

```bash
python build_db.py          # 可选
python export_static.py --slides
```

再把 `site/` 推到本仓库。
