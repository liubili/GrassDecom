// SPDX-FileCopyrightText: 2026 liubili
// SPDX-License-Identifier: GPL-3.0-only
import { writeFile } from "node:fs/promises";

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/liubili/GrassDecom${path}`, {
    headers: { "X-GitHub-Api-Version": "2026-03-10" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
  return response.json();
}

// One page covers 30 weeks, newest first. Each week starts on Sunday.
const [repo, weeks] = await Promise.all([github(""), github("/stargazers/history")]);
const today = new Date().toISOString().slice(0, 10);
const created = repo.created_at.slice(0, 10);
const series = weeks.reverse().flatMap(({ week, days }) => days.map((count, index) => ({
  date: new Date((week + index * 86400) * 1000).toISOString().slice(0, 10),
  count,
}))).filter(({ date }) => date >= created && date <= today).slice(-90);

const day = 86_400_000;
const expected = Math.min(90, 1 + (Date.parse(today) - Date.parse(created)) / day);
const incomplete = series.some(({ date, count }, i) =>
  Date.parse(date) !== Date.parse(today) - (expected - 1 - i) * day ||
  !Number.isSafeInteger(count) || count < 0);
if (series.length < 2 || series.length !== expected || incomplete) {
  throw new Error("Incomplete star history. Keeping the current chart.");
}

const peak = Math.max(1, ...series.map(d => d.count));
const points = series.map(({ count }, i) =>
  [(64 + 692 * i / (series.length - 1)).toFixed(1), (148 - count / peak * 76).toFixed(1)]);
const dots = [points[0], points.at(-1)].map(([x, y]) =>
  `<circle cx="${x}" cy="${y}" r="5"/>`).join("\n    ");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="208" viewBox="0 0 800 208" role="img" aria-labelledby="title desc">
  <title id="title">GrassDecom · Star History</title>
  <desc id="desc">Daily stars from ${series[0].date} to ${today}. Total for this period: ${series.reduce((sum, d) => sum + d.count, 0)}.</desc>
  <style>
    svg { font: 15px system-ui, sans-serif; fill: #59636e; color: #08785f }
    rect { fill: #fff; stroke: #d1d9e0 }
    .heading { font-size: 20px; font-weight: 600; fill: #1f2328 }
    .grid { stroke: #d1d9e0 }
    @media (prefers-color-scheme: dark) {
      svg { fill: #a6b2be; color: #47d4ab }
      rect { fill: #0d1117; stroke: #3d444d }
      .heading { fill: #f0f6fc }
      .grid { stroke: #3d444d }
    }
  </style>
  <rect x=".5" y=".5" width="799" height="207" rx="12"/>
  <text class="heading" x="26" y="38">Star History</text>
  <text x="774" y="37" text-anchor="end">Stars per day</text>
  <path class="grid" d="M64 72H756 M64 148H756" stroke-dasharray="4 5"/>
  <g text-anchor="end">
    <text x="48" y="77">${peak}</text>
    <text x="48" y="153">0</text>
  </g>
  <polyline points="${points.join(" ")}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
  <g fill="currentColor">
    ${dots}
  </g>
  <text x="64" y="184">${series[0].date}</text>
  <text x="756" y="184" text-anchor="end">${today}</text>
</svg>
`;
await writeFile(new URL("../docs/star-history.svg", import.meta.url), svg);
