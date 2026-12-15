# 开发

源码可以直接运行。进入扩展管理页，加载 `extension/`，改完后点刷新。

打包使用 Node.js 22.16 或更新版本。浏览器测试需要 Playwright 随附的 Chromium。

```sh
npm ci
npx playwright install chromium
npm test
npm run test:browser
npm run pack
```

`dist/` 内是安装包与 SHA-256 校验文件。环境变量 `GD_CHROME` 可以指定 Chrome for Testing 路径。

反馈问题时请注明浏览器版本，尽量附一个能复现问题的小网页。不要提交账号信息或客户文件。

本项目采用 [GPL-3.0-only](LICENSE)。请确认你有权按该许可提交修改。
