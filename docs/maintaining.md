# 维护流程

## Issue

- 先核对版本、安装方式、复现步骤和最小示例。区分现场观察、模拟复现和推测。
- 用 `bug`、`enhancement`、`documentation` 或 `question` 分类。重复问题关联到原帖，说明后再关闭。
- 发现隐私或安全风险时，请提交者移除敏感内容，改用[私密漏洞报告](../SECURITY.md)。避免在回复中再次引用敏感内容。

## PR

1. 核对目标分支和范围。首次贡献若需要批准运行 CI，先审阅工作流、脚本和依赖变更。外部代码用 `pull_request` 在 GitHub 托管的临时环境运行，令牌只读，不提供仓库密钥。
2. 检查复现步骤和回归测试。重点看站点权限、网络请求、SVG 安全、表单隐私、中英文提示。界面改动用本地测试页验证。
3. 确认最新提交的 `Extension checks` 通过，讨论已解决。由维护者决定合并，通常用 Squash and merge，保留贡献者署名。在 PR 正文用 `Closes #123` 关联已解决的 Issue。
4. 合并后复查 `main` 的 CI。发现回归时，用新的修复或回退 PR 保留变更记录。

## 发布

1. 在发布 PR 中更新 `extension/manifest.json`、`package.json` 和 `package-lock.json` 的项目版本，核对权限、隐私说明和下载链接。小修复可在同一维护者 PR 中完成。
2. 从检查通过的 `main` 提交构建。执行[贡献指南](../CONTRIBUTING.md)中的命令，把 ZIP 解压到空目录，再用 `npm run test:browser -- <解压目录>` 测试实际交付文件。确认清单位于压缩包根目录。
3. 给这个提交打 `vX.Y.Z` 标签。GitHub Release 附上 `GrassDecom-X.Y.Z.zip` 和 `SHA256SUMS.txt`，说明用户能看到的变化、关联 Issue 和升级步骤。
4. 从公开下载地址取回 ZIP 校验 SHA-256，验证 README 下载链接。商店单独提交同一安装包，确认审核结果后再更新商店状态。

README 的徽章由 GitHub 和 Shields.io 提供。发布前在仓库根目录运行 `node tools/star-history.mjs`，将生成的 `docs/star-history.svg` 随发布 PR 提交。图中显示最近 90 天内每日新增的 Star，点击可查看最新趋势。
