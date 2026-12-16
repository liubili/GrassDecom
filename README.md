# GrassDecom

[![GitHub Stars](https://img.shields.io/github/stars/liubili/GrassDecom?style=flat&logo=github&label=Stars&color=edae32)](https://github.com/liubili/GrassDecom/stargazers)
[![JavaScript](https://img.shields.io/github/languages/top/liubili/GrassDecom?logo=javascript&color=f1e05a)](https://github.com/liubili/GrassDecom/tree/main/extension)
[![Release](https://img.shields.io/github/v/release/liubili/GrassDecom?logo=github&label=Release&color=09745d&sort=semver)](https://github.com/liubili/GrassDecom/releases/latest)
[![CI](https://github.com/liubili/GrassDecom/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/liubili/GrassDecom/actions/workflows/ci.yml)
[![GPL-3.0-only](https://img.shields.io/github/license/liubili/GrassDecom?label=License&color=2563af)](LICENSE)

把网页元素或当前视口导出为 SVG，也可以嵌入本地图片。支持 Chrome 和 Edge。

[下载](https://github.com/liubili/GrassDecom/releases/latest) · [反馈](https://github.com/liubili/GrassDecom/issues/new/choose) · [爱发电](https://ifdian.net/a/liu_bili_Grass) · [English](docs/README.en.md)

![导出预览](docs/preview.png)

## 安装

解压安装包，在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，点击「加载已解压的扩展程序」，选择解压目录。使用源码时选择 `extension` 目录。

手动更新时，将新版解压到原目录，重新加载扩展并刷新网页。

## 使用

点击扩展图标，选择元素或当前视口。预览后可复制代码或下载 SVG。

选取时用 ↑ 和 ↓ 调整层级，Enter 确认，Esc 取消。

请从工具栏打开扩展。如果提示无法读取网页，检查浏览器是否允许扩展访问当前网站。浏览器内置页和扩展商店无法导出。

支持内外阴影、文字阴影、轮廓投影（`drop-shadow`）、线性和径向渐变。复杂特效、跨域图片和部分字体可能有差异。AE 和 Blender 导出还在开发中。

## 图片

用「导入图片」按首张图片的尺寸新建 SVG，也可以把图片拖进已有预览。拖动图片或用方向键调整位置，修改宽度时会保持比例。

支持 PNG、JPEG、WebP 和 GIF，每张最多 6 MiB，每份 SVG 最多 12 张。本地图片以原文件嵌入，离线可见。照片的拍摄信息也会保留，分享前请检查。

[参与开发](CONTRIBUTING.md) · [安全反馈](SECURITY.md) · [隐私](PRIVACY.md) · [GPL-3.0-only](LICENSE)

[![Star History Chart](https://api.star-history.com/svg?repos=liubili/GrassDecom&type=Date)](https://www.star-history.com/#liubili/GrassDecom&Date)
