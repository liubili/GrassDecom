// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";

const browser = await chromium.launch({ channel: "chromium", executablePath: process.env.GD_CHROME });
try {
  const page = await browser.newPage();
  const logo = await readFile("extension/icons/mark.svg", "utf8");
  await page.setContent("<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>" + logo);
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await writeFile("extension/icons/" + size + ".png", await page.screenshot({ omitBackground: true }));
  }
} finally {
  await browser.close();
}
