# GrassDecom 隐私说明

2026-12-16 · v0.3.x

点击扩展并选择导出后，GrassDecom 读取当前页面选区或视口内的布局、文字、样式和可读取的图片，在本机生成 SVG。扩展只在当前操作中使用这些内容，不上传网页，不采集使用统计，不建立账户或保存导出历史。

网页原图取自浏览器的同源 HTTP 缓存、网页内嵌数据或同源 Blob。扩展只查询缓存，不向其他网站请求原图。受网站 Service Worker 控制的页面会跳过 HTTP 缓存查询。网页自身仍可能加载或校验图片。扩展不会把图片的请求地址或请求头写入 SVG。

原图会完整嵌入，网页裁剪掉的部分和照片中的定位等信息也可能保留。拿不到原文件时，扩展会尝试把可读取的 `<img>` 画面保存为 PNG 快照，其余图片会跳过。可在预览的「网页图片」中检查并单独保存。

通过文件选择框或拖放导入的图片仅在预览页处理。SVG 会保留原始图片数据，包括文件中可能已有的拍摄时间、定位等元数据。移动、缩小或用其他图层遮挡图片后，完整原图仍可从 SVG 中提取。移除图层后再下载或复制，新文件中就不再包含该图层。

标准表单值和可编辑区域会跳过。普通文字、自定义控件和图片仍可能含有私人信息。分享前请检查文件。下载的文件和复制的内容由你的设备或同步服务管理。

GitHub 和爱发电链接仅在你主动打开时访问，适用各自的隐私政策。扩展不会把网页或导出内容附在链接中。

GrassDecom 对用户数据的使用和传输遵守 Chrome 网上应用店的[用户数据有限使用要求](https://developer.chrome.com/docs/webstore/program-policies/limited-use)。

联系开发者 [liubili](https://github.com/liubili/GrassDecom/issues)。公开反馈请勿附带私人页面或敏感文件。

# Privacy

When you request an export, GrassDecom reads layout, text, styles and accessible images in the selected element or visible page to generate an SVG on your device. Page content is used only for that operation. The extension does not upload pages, collect analytics, create accounts or keep an export history.

Page originals come from the same-origin HTTP cache, inline data or same-origin blobs. The extension uses cache-only lookups and does not request originals from other sites. HTTP cache lookups are skipped on pages controlled by a service worker. The page itself may still load or revalidate images. The extension does not write image request URLs or headers into the SVG.

Embedded originals can include areas cropped by the page and metadata such as location. If a file is unavailable, GrassDecom tries to save a PNG snapshot of a readable `<img>`. Other unavailable images are skipped. Review and save individual files under **Page images** in the preview.

Images you select or drop are processed locally in the preview tab. The SVG contains the original file bytes, including any metadata such as location and capture time. Anyone with the SVG can extract the original image even after resizing or covering it. Remove the layer before saving or copying to exclude it.

Standard form values and editable regions are skipped. Other visible text, custom controls and images may contain personal information. Check files before sharing. Your device or sync provider manages downloads and clipboard contents.

Links to GitHub and Afdian open only at your request. Those sites have their own privacy policies. The extension does not attach page or export data to these links.

GrassDecom's use and transfer of user data complies with the [Chrome Web Store Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use).

[Contact the developer](https://github.com/liubili/GrassDecom/issues). Avoid posting sensitive files or private URLs in public issues.
