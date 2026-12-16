# 参与 GrassDecom

欢迎用中文或英文提交 [Issue](https://github.com/liubili/GrassDecom/issues/new/choose) 和 PR。修错字或小修复可以直接发 PR。新增权限、改动导出格式或引入依赖前，建议先开 Issue 讨论用例。

## 反馈问题

请附扩展版本、安装方式、浏览器和系统版本、复现步骤、期望及实际结果。一个能复现的短 HTML 文件往往比完整项目更有用。分享前检查截图和 SVG 里的文字、图片及链接。安全问题请走[私密通道](SECURITY.md)。

## 本地运行

在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，选择「加载已解压的扩展程序」，打开 `extension/`。修改后重新加载扩展，刷新测试网页。

测试和打包需要 Node.js 22.16 或更高版本。CI 使用 Node.js 24。

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm test
npm run test:browser
npm run pack
```

Linux 若缺少浏览器依赖，可使用 `npx playwright install --with-deps chromium`。设置 `GD_CHROME` 可指定 Chrome for Testing 的可执行文件。浏览器测试只访问本机测试页面。安装包和校验文件生成在 `dist/`。

## 提交 PR

1. Fork 仓库，从最新的 `main` 新建分支，例如 `fix/popup-access`。一个 PR 解决一个问题。
2. 修复缺陷时，先用回归测试复现。界面文字同步更新 `extension/_locales/en/` 和 `zh_CN/`。涉及权限、网络或隐私的改动请说明原因。
3. 提交源码、测试和适用的文档。不要提交安装包、浏览器配置、密钥或真实用户数据。版本号由维护者发布时统一更新。
4. 推送分支并向 `liubili/GrassDecom:main` 发起 PR。按模板填写改动、验证方法和已知限制。有对应 Issue 时写 `Closes #123`。只改文档可说明检查过的链接或示例。
5. 首次贡献的 CI 可能等待维护者放行。在同一分支继续推送即可更新 PR。维护者会审阅改动、核对检查结果并处理讨论，再合并。

提交前请确认有权以 [GPL-3.0-only](LICENSE) 许可贡献代码。请遵守[社区约定](CODE_OF_CONDUCT.md)。维护者可参阅[审阅和发布流程](docs/maintaining.md)。

## English

[Report a bug or request a feature](https://github.com/liubili/GrassDecom/issues/new/choose) in English or Chinese. Include the extension version, installation method, browser, OS, steps and expected vs. actual behavior. A small public HTML example helps. Redact screenshots and SVGs. [Report security issues privately](SECURITY.md).

Load `extension/` unpacked in Chrome or Edge. Reload the extension and refresh the test page after changes. Run the commands above with Node.js 22.16+ and Playwright Chromium. On Linux, use `npx playwright install --with-deps chromium` if dependencies are missing.

Fork the project, branch from the latest `main`, and open a focused PR against `liubili/GrassDecom:main`. Small fixes can go straight to a PR. Discuss new permissions, dependencies and export format changes first. Add a regression test for fixes, update both locales for UI text, and describe any privacy impact. Leave version bumps and ZIP files to the maintainer. Fill out the PR template and link related issues. First-time workflows may need approval. Push updates to the same branch.

Contribute only work you can license under [GPL-3.0-only](LICENSE). See our [community guidelines](CODE_OF_CONDUCT.md).
