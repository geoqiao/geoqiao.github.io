# 文章附件维护

GitHub Discussions 是本站正文的唯一来源，`published` 标签控制上线。站点工作流导出 Discussion 后，由 Cloudflare Workers Builds 通过 `main` 自动部署。需要定位旧 Issue 时，先查 [迁移对照表](../content-migrations/discussions.json)。例如旧 Issue #73 对应 Discussion #181。维护时以目标 Discussion 为准。

## 新文章配图

1. 在独立工作树里创建本站仓库的 `assets/<slug>` 素材分支。把原件放在 `assets/<slug>/`，用内容 SHA-256 的前 16 位作为文件名，保留正确扩展名。若短摘要碰撞，加长摘要，保留两份原件。
2. 在素材分支提交并推送，记录完整 **40 位 commit SHA**。严禁向 `main` 推送文章配图，素材分支应独立保留。
3. 用公开的固定版本 URL 下载确认可访问，并比对文件内容 SHA-256。确认后把固定版本链接写入目标 Discussion 的正文。Markdown 和 Atom 保留作者使用的附件 URL，生产构建不下载附件。

```markdown
![说明](https://raw.githubusercontent.com/geoqiao/geoqiao.github.io/<40-character-sha>/assets/<slug>/<hash>.png)
[下载 CSV](https://raw.githubusercontent.com/geoqiao/geoqiao.github.io/<40-character-sha>/assets/<slug>/<hash>.csv)
```

需要 GitHub 文件预览时使用 `https://github.com/geoqiao/geoqiao.github.io/blob/<40-character-sha>/<path>`。正文使用固定版本绝对 URL，避免分支名、临时签名 URL 和站内相对路径。更新附件时新增文件和 commit，再更新正文链接。保留旧文件及其可达的 commit。

## 历史附件

旧的 `assets/issues/<issue-number>/` 和 `assets/charts/` 以及已引用的固定版本链接继续保留。[旧附件迁移记录](../content-migrations/attachments-2026-09.json)保存原 URL、文件路径、commit、SHA-256 和字节数。当时的本地 Issue 和评论快照位于 `.scratch/attachment-migration-2026-09-05/`，仅供恢复核对。迁移细节见 [Discussions cutover](discussions.md)。
