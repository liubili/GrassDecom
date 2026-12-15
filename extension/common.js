// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
const msg = (key) => chrome.i18n.getMessage(key);
const byId = (id) => document.getElementById(id);
document.documentElement.lang = chrome.i18n.getUILanguage();
for (const elem of document.querySelectorAll("[data-msg]")) elem.textContent = msg(elem.dataset.msg);
