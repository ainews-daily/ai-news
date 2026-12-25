// 删除三个月前的日报：data/YYYY-MM-DD.js 文件和 manifest.js 里对应的日期一起删。
// 用法：node scripts/prune-old-daily.mjs [--dry-run] [--today=YYYY-MM-DD]
// GitHub Actions 每 3 小时会自动跑一次（见 .github/workflows/update.yml），
// 本地手动跑也可以。最新一期即使超过三个月也保留，免得日报停更时网站被删空；
// 工具库和设计页是从往期日报汇总的，所以它们也只保留最近三个月的内容。

import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

export const KEEP_MONTHS = 3;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(s) {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 北京时间的今天（云端是 UTC 时区，不能直接用本地日期）
export function beijingToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// today 往前推 months 个日历月；目标月没有这一天时取月末（如 5 月 31 日往前 3 个月是 2 月 28/29 日）
export function cutoffDate(today, months = KEEP_MONTHS) {
  const [y, m, d] = today.split("-").map(Number);
  const total = y * 12 + (m - 1) - months;
  const cy = Math.floor(total / 12);
  const cm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const cd = Math.min(d, lastDay);
  const pad = (n) => String(n).padStart(2, "0");
  return `${cy}-${pad(cm)}-${pad(cd)}`;
}

// 哪些期该删：日期早于截止日的（正好三个月前那天还保留），但最新一期永远保留
export function planPrune(dates, today, months = KEEP_MONTHS) {
  const cutoff = cutoffDate(today, months);
  const sorted = [...new Set(dates.filter(isRealDate))].sort().reverse();
  let expired = sorted.filter((d) => d < cutoff);
  if (sorted.length && expired.length === sorted.length) {
    expired = expired.slice(1); // 全都过期时留住最新一期
  }
  const keep = sorted.filter((d) => !expired.includes(d));
  return { cutoff, expired, keep };
}

function loadManifest(path) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(path, "utf8"), sandbox, { filename: path });
  return sandbox.window.AI_DAILY_MANIFEST;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const todayArg = args.find((a) => a.startsWith("--today="))?.slice("--today=".length);
  const today = todayArg || beijingToday();
  if (!isRealDate(today)) {
    console.error(`日期不对：${today}，用法：node scripts/prune-old-daily.mjs [--dry-run] [--today=YYYY-MM-DD]`);
    process.exit(2);
  }

  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const dataDir = join(root, "data");
  const manifestPath = join(dataDir, "manifest.js");
  const manifest = loadManifest(manifestPath);
  if (!Array.isArray(manifest)) {
    console.error("data/manifest.js 里没有日期列表，不敢删，先检查这个文件。");
    process.exit(1);
  }

  const fileDates = readdirSync(dataDir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.js$/.test(f))
    .map((f) => f.slice(0, -3));
  const { cutoff, expired, keep } = planPrune([...manifest, ...fileDates], today);

  if (!expired.length) {
    console.log(`没有超过三个月的日报（保留 ${cutoff} 及以后），共 ${keep.length} 期，无需删除。`);
    process.exit(0);
  }

  for (const d of expired) {
    if (!dryRun) rmSync(join(dataDir, `${d}.js`), { force: true });
  }
  const newManifest = manifest.filter((d) => !expired.includes(d)).sort().reverse();
  if (!dryRun) {
    const list = newManifest.length ? `["${newManifest.join('", "')}"]` : "[]";
    writeFileSync(manifestPath, `window.AI_DAILY_MANIFEST = ${list};\n`, "utf8");
  }
  console.log(
    `${dryRun ? "[预览] 将删除" : "已删除"} ${expired.length} 期三个月前的日报（${cutoff} 之前）：${expired.join("、")}` +
      `；保留 ${keep.length} 期，最新 ${keep[0] || "无"}。`
  );
}
