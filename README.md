# geoqiao.me

Status: **active**

The checked-in export and production workflow still use Issues (v1). The reader also supports Discussions (v2). See the [cutover checklist](docs/discussions.md) before changing the source.

当前生产流程仍从 Issues 导出。切换到 Discussions 后，博客按讨论编号加载 Giscus，首页精选按文章 slug 查找。About 不显示评论。切换步骤、时间戳保留和回退方法见[迁移说明](docs/discussions.md)。以下发布步骤适用于 v1。

The site is an [Astro](https://astro.build/) project with its own design, **[Geo](docs/geo.md)**. Content is written in GitHub Issues; [escaping](https://github.com/geoqiao/escaping) exports the published Issues as Markdown and this repository builds every page from them. For local development, run `bun run dev` using the committed content export.

这是站点源码仓库。站点内容来自 GitHub Issues。工作流用 escaping 把已发布的 Issue 导出为 Markdown（`content/`），通过 Astro 构建和 Cloudflare 离线检查后，将 `content/` 与 `data/issue-comments/` 的改动提交回 main。Cloudflare Workers Builds 随 main 提交发布主站。`content/` 由工作流写入，请勿手工修改。

文章评论来自原 GitHub Issue，在 Astro 构建时从 `data/issue-comments/index.json` 读入。评论新增、编辑或删除时，评论工作流只刷新对应的已发布文章，每天再做一次全量校对。手动在仓库根目录运行 `GITHUB_TOKEN="$(gh auth token --hostname github.com)" node scripts/sync-issue-comments.mjs` 可刷新全部，追加 `--issue 18` 可只刷新一篇。这个命令只读取 GitHub。

主要源码：

- GitHub Issues：Blog 与 About 内容源
- `config.yaml`：站点配置。escaping 读取仓库、作者白名单和 About Issue；站点读取其余部分（身份、导航、SEO、评论、旧地址、项目）
- `src/`：页面、布局、Markdown 渲染与清洗、feed/sitemap/搜索索引；`src/site.config.ts` 是首页精选文章等展示选项
- `public/`：原样发布的静态资源（`public/assets/` 即 `/assets/`）
- `config.yaml` 的 `projects:`、`src/project-pages/`：项目目录与独立产品首页；每个项目需要 `src/project-pages/<slug>.html`，发布在 `/projects/<slug>/`
- `.github/workflows/content.yml` 负责导出、检查和提交内容。主站的 Cloudflare 配置在 `cloudflare/`，`www` 跳转 Worker 的配置在 `worker/`。
- `assets/profile/`：头像原件；Geo 使用 `public/assets/images/avatar.png` 的本地副本作为头像与 favicon
- `assets/social/`：全站分享图；`seo.social_image` 引用固定 commit 直链，维护步骤见[图片说明](assets/social/README.md)
- `assets/issues/<issue-number>/`：文章附件原件；正文使用固定 commit 的 GitHub 直链
- `assets/charts/`：已有 #62 图表与 CSV，保留原路径
- `content-migrations/`：附件迁移映射与 SHA-256 校验值，以及切换时生成的讨论映射和文章日期基线

附件上传顺序、备份及部署边界见 [附件维护约定](docs/attachments.md)。

`dist/`（站点）与 `build/`（内容导出）只包含本地或 CI 构建生成物，不提交到仓库。旧的根目录 HTML/feed/sitemap/robots、`blog/`、`tag/` 和 `templates/Escape2/` 均为历史生成物，不是源码。

## 本站博客发布规范

escaping 的通用契约允许省略部分元数据，但本站博客必须显式填写 `slug`、`description`、`created_date`。
`slug` 使用表达文章主题的英文单词，以连字符分隔，可含年份；正式地址为 `/blog/{slug}/`，不使用 Issue 编号或纯数字占位。`description` 是简洁的内容摘要，`created_date` 是带引号的真实原始创作日期。
标题使用 Issue 原生标题，类型/标签/发布状态使用 GitHub labels；Issue body 的 front matter 仅保留上述三项。

正文标题从二级（`##`）开始。Issue 原生标题是页面唯一的 `<h1>`。构建和静态测试会解析生成的 HTML，博客详情页缺少一级标题或出现多个一级标题都会失败。

既有文章通常保持地址不变。作者明确授权纠正错误地址时，先在 `config.yaml` 的 `redirects` 增加旧地址到新地址的一行，再修改最新远端 Issue 的 slug；不从本地历史稿覆盖正文。构建把每个旧地址（带或不带结尾斜杠）写进 Cloudflare 的 `_redirects`，一步 301 到文章；旧地址仍是文章页时，文章页优先，这条跳转暂不生成（构建日志给出警告）。
修改后核验新页、旧址跳转、首页、Atom、sitemap 和评论的原 Issue 绑定；不得因改地址新建 Issue、重置日期或搬动附件。

同一篇文章再次改名时，保留原来那行，并追加当前地址到新地址的一行。站点沿着这些行找到仍存在的文章页，让所有旧地址直接跳到最新地址，不依赖顺序；循环的旧地址会让构建失败。

## 内容变更与撤稿

工作流监听 Issue 的创建、编辑、标签变更、关闭、重开、删除与转移。
`deleted`、`transferred` 是 GitHub 支持的 [`issues` 事件类型](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issues)，不是需要创建的标签；这类事件要求工作流文件位于默认分支。

移除 `published` 才是常规撤稿操作，仅关闭 Issue 不会撤稿。撤稿、删除或转移时，一并处理 `src/site.config.ts` 的 `featuredPosts`、指向该文的正文内链和 `redirects` 里指向它的行；指向已不存在页面的站内链接会让构建失败，失效的精选文章和旧地址只给出警告并被略过。只有构建、校验和部署全部成功后，线上内容才更新；不要删除校验来绕过失败。

## 构建与升级

工作流里的 `uvx escaping-site@X.Y.Z` 是 escaping 版本的唯一固定值；升级时改版本号。
`uvx` 从 PyPI 安装这个版本到临时环境并导出内容，PyPI 上已发布的版本不可覆盖；导出格式见 [content export v1](https://github.com/geoqiao/escaping/blob/main/docs/contracts/content-export-v1.md)，站点只接受 `export_version: 1`。
站点依赖由 `bun.lock` 固定，CI 使用 `bun install --frozen-lockfile`。

| 环节 | 约定 |
| --- | --- |
| 测试 | 站点 unittest 在导出前运行：`uv run --no-project --python 3.14 --with pyyaml==6.0.3`；Markdown 清洗规则的测试在构建前运行：`bun run test` |
| 导出 | `escaping-site export` 读取根目录 `config.yaml`，校验 Issue 并把已发布内容写到 `content/` |
| 构建 | `bun run build` 生成整站（含 `/projects/<slug>/` 和 `_redirects`）到 `dist/`，并检查所有站内链接都指向已生成的页面或文件 |
| 提交内容 | main 上构建通过且 `content/` 有变化时，workflow 以 `github-actions[bot]` 提交 `content: update from Issues`；内容没变就不提交，构建失败也不提交 |
| 发布 | Cloudflare 的 Git 构建在 main 的每次提交后构建并部署；分支不部署。有 Issue 被跳过时其余内容照常提交和发布，随后工作流标红并列出这些 Issue |

本地预览与检查见 [Geo 说明](docs/geo.md)。

切换到 `cf@1.1.0` 时，在 `geoqiao-me` 的 Settings → Builds 设置以下参数。

- Workers Builds 生产分支 `main`，根目录 `cloudflare`，包含路径 `*`，关闭分支预览。
- 构建变量 `NODE_VERSION=24.24.0`、`BUN_VERSION=1.3.13`、`SKIP_DEPENDENCY_INSTALL=true`。
- 构建命令 `node -v && bun -v && bun install --frozen-lockfile && bun run --cwd .. build && bun run cf:cli build`。
- 部署命令 `test "$WORKERS_CI" = 1 && test "$WORKERS_CI_BRANCH" = main && test "$(git rev-parse HEAD)" = "$WORKERS_CI_COMMIT_SHA" && bun run cf:cli deploy --prebuilt`。

`cloudflare/cloudflare.config.ts` 声明主站 Worker 和自定义域名 `geoqiao.me`，`cloudflare/wrangler.config.ts` 指定 Astro 生成的 `dist/`。`dist/_redirects` 保留旧地址和尾斜杠 301 规则，`public/_headers` 保留跨域读取。本地运行 `bun run cloudflare:build`、`bun run cloudflare:dry-run`，也可用 `bun run cloudflare:dev` 验证 Cloudflare 路由。

`worker/cloudflare.config.ts` 配置单独的 `geoqiao-me-www` Worker。`www.geoqiao.me` 以 301 跳转到主域名，保留路径和查询串。这个 Worker 继续手动发布。先运行 `bun run www:build && bun run www:dry-run` 预检，获准后运行 `bun run www:deploy`。

GitHub Pages 的设置（自定义域名 `geoqiao.me`）保持不动：它让 `geoqiao.github.io` 的旧地址继续 301 到 `geoqiao.me`。DNS 里不再有指向 GitHub 的记录。

升级前保留当前配置、工作流、escaping 版本和锁文件。可在 Worker 的 Deployments 页面恢复已验证的版本。
先推分支检查安装、构建和完整产物，再合入 main；上线后检查页面、旧链接、feed、
sitemap 和静态资源。构建成功不代替线上检查。

回滚通过新 revert commit 成套恢复已验证的 Config、workflow、站点源码与 escaping 版本，
不能只回退 pin。先核对期间的代码和 Issue 变化，以及当前内容对旧版本的兼容性；
代码回滚不会撤销 Issue 编辑。保留成功产物，不覆盖期间的新内容。

## 浏览器支持

开发目标为当前稳定版 Chrome、Edge、Firefox 和 Safari（含 iOS Safari）。文章与基础导航保持静态可读；搜索等增强交互使用渐进增强，新 API 保留必要的轻量回退。实际验证浏览器随改动记录。

支持 WebMCP 的 Chrome 可以通过 `search_blog_posts` 搜索已发布的博客文章。若要为特定来源启用 Chrome WebMCP Origin Trial，在构建时设置该来源的 `WEBMCP_ORIGIN_TRIAL_TOKEN`。省略变量时，页面省略对应的 meta 标签。

## Geo 主题

首页依次展示带手写注释的个人介绍、项目网格、精选文章和最近文章。内页使用左侧导航，手机使用 Menu 展开导航。支持深浅主题、搜索、文章目录和 GitHub Issue 评论。布局与交互见 [Geo 说明](docs/geo.md)。

项目目录保留 Boji Club，页脚提供 GitHub、Twitter/X、视频号、抖音和 RSS。视频号 `/channels/` 展示官方作品二维码，进入作品后可点头像查看主页；二维码来源见 [来源记录](public/assets/images/weixin-video-qr-source.md)。
