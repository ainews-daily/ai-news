import { test } from "node:test";
import assert from "node:assert/strict";
import { beijingToday, cutoffDate, planPrune } from "./prune-old-daily.mjs";

test("截止日是三个日历月前", () => {
  assert.equal(cutoffDate("2026-12-25"), "2026-09-25");
  assert.equal(cutoffDate("2027-01-15"), "2026-10-15");
});

test("目标月没有这一天时取月末", () => {
  assert.equal(cutoffDate("2026-05-31"), "2026-02-28");
  assert.equal(cutoffDate("2024-05-31"), "2024-02-29"); // 闰年
});

test("正好三个月前那天保留，更早的删除", () => {
  const { expired, keep } = planPrune(
    ["2026-12-18", "2026-10-14", "2026-09-25", "2026-09-24", "2026-09-01"],
    "2026-12-25"
  );
  assert.deepEqual(expired, ["2026-09-24", "2026-09-01"]);
  assert.deepEqual(keep, ["2026-12-18", "2026-10-14", "2026-09-25"]);
});

test("全都过期时保留最新一期，网站不删空", () => {
  const { expired, keep } = planPrune(["2026-08-01", "2026-07-01"], "2026-12-25");
  assert.deepEqual(expired, ["2026-07-01"]);
  assert.deepEqual(keep, ["2026-08-01"]);
});

test("乱序和重复日期也能处理", () => {
  const { expired, keep } = planPrune(["2026-09-01", "2026-12-18", "2026-12-18"], "2026-12-25");
  assert.deepEqual(expired, ["2026-09-01"]);
  assert.deepEqual(keep, ["2026-12-18"]);
});

test("没有日报时不删任何东西", () => {
  assert.deepEqual(planPrune([], "2026-12-25").expired, []);
});

test("今天按北京时间算", () => {
  // UTC 12 月 25 日 16:30 = 北京时间 12 月 26 日 00:30
  assert.equal(beijingToday(new Date("2026-12-25T16:30:00Z")), "2026-12-26");
  assert.equal(beijingToday(new Date("2026-12-25T03:00:00Z")), "2026-12-25");
});
