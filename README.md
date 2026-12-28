# 文件工作室 · 下载页

这是「文件工作室」的稳定下载页，托管在 GitHub Pages；文件本体存放在本仓库的 **GitHub Releases** 里。

- 页面：由 `github-site/` 下的 `index.html`、`style.css`、`app.js` 组成，数据来自 `files.json`
- 文件：每次同步会新建一个 tag 为 `files-YYYYMMDD-HHmmss` 的 release，并把文件作为 asset 上传；未变化的文件复用旧链接
- 更新：在手机上的文件工作室上传/删除文件后，运行 `node scripts/publish-github.mjs` 即可自动同步
- 隐藏文件（管理台里「仅管理员」）不会发布到这里

> 本页面由脚本自动维护，请尽量不要直接手改 `files.json`。
