# GrassDecom

[![GitHub Stars](https://img.shields.io/github/stars/liubili/GrassDecom?style=flat&logo=github&label=Stars&color=edae32)](https://github.com/liubili/GrassDecom/stargazers)
[![JavaScript](https://img.shields.io/github/languages/top/liubili/GrassDecom?logo=javascript&color=f1e05a)](https://github.com/liubili/GrassDecom/tree/main/extension)
[![Release](https://img.shields.io/github/v/release/liubili/GrassDecom?logo=github&label=Release&color=09745d&sort=semver)](https://github.com/liubili/GrassDecom/releases/latest)
[![CI](https://github.com/liubili/GrassDecom/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/liubili/GrassDecom/actions/workflows/ci.yml)
[![GPL-3.0-only](https://img.shields.io/github/license/liubili/GrassDecom?label=License&color=2563af)](../LICENSE)

Export web elements and viewports as SVG, or embed local images. For Chrome and Edge.

[Download](https://github.com/liubili/GrassDecom/releases/latest) · [Issues](https://github.com/liubili/GrassDecom/issues/new/choose) · [Sponsor](https://ifdian.net/a/liu_bili_Grass) · [中文](../README.md)

![SVG preview](preview-en.png)

## Install

Extract the ZIP. Turn on Developer mode in `chrome://extensions` or `edge://extensions`. Choose **Load unpacked** and select the extracted folder. For a source checkout, select `extension`.

To update, extract the new ZIP into the same folder, reload the extension and refresh the page.

## Use

Click the extension icon. Pick an element or the current viewport, then copy the code or download the SVG.

Use ↑ and ↓ to change the selection, Enter to confirm and Esc to cancel.

Open the extension from the toolbar. If access fails, check site access for the extension. Browser pages and extension stores cannot be exported.

Supports box shadows, text shadows, CSS `drop-shadow()`, linear gradients and radial gradients. Complex effects, cross-origin images and some fonts may differ. After Effects and Blender exports are in development.

## Images

Use **Import images** to start an SVG at the first image’s dimensions, or drag files onto an existing preview. Drag a layer or use the arrow keys to move it. Changing its width preserves the aspect ratio.

PNG, JPEG, WebP and GIF files are embedded byte for byte and work offline. Up to 6 MiB per file and 12 images per SVG. Check photo metadata before sharing.

[Contribute](../CONTRIBUTING.md#english) · [Security](../SECURITY.md) · [Privacy](../PRIVACY.md) · [GPL-3.0-only](../LICENSE)

[![Star History Chart](https://api.star-history.com/svg?repos=liubili/GrassDecom&type=Date)](https://www.star-history.com/#liubili/GrassDecom&Date)
