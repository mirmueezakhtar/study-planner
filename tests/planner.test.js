const test = require("node:test");
const assert = require("node:assert");
const P = require("../planner.js");

const everyDay = (m) => [m, m, m, m, m, m, m];

function course(id, exam, n, difficulty = 2) {
  return { id, name: id.toUpperCase(), exam, topics: Array.from({ length: n }, (_, i) => ({ id: "t" + i, name: "Topic " + i, difficulty })) };
}

test("all sessions land before the exam", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(240), courses: [course("os", "2026-12-20", 5)] });
  for (const day of Object.keys(r.days)) {
    assert.ok(day >= "2026-12-01" && day < "2026-12-20", day);
  }
  assert.strictEqual(r.unscheduled.length, 0);
});

test("daily free time is never exceeded", () => {
  const free = [0, 120, 120, 60, 120, 90, 180];
  const r = P.plan({ start: "2026-12-01", freeMinutes: free, courses: [course("a", "2026-12-15", 6), course("b", "2026-12-18", 6, 3)] });
  for (const [day, list] of Object.entries(r.days)) {
    const total = list.reduce((n, s) => n + s.minutes, 0);
    const [y, m, d] = day.split("-").map(Number);
    assert.ok(total <= free[new Date(y, m - 1, d).getDay()], day + " " + total);
  }
});

test("reviews come after the learn session", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(300), courses: [course("nlp", "2026-12-30", 2)] });
  const all = Object.values(r.days).flat().filter((s) => s.topic === "t0");
  const learn = all.find((s) => s.kind === "learn");
  for (const s of all.filter((s) => s.kind.startsWith("review"))) assert.ok(s.date > learn.date);
  assert.ok(all.length >= 4, "expected several reviews with a month to go");
});

test("a final revision block is added the day before the exam", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(300), courses: [course("pdc", "2026-12-10", 1)] });
  assert.ok(r.days["2026-12-09"].some((s) => s.kind === "final"));
});

test("not enough time gives a warning and unscheduled sessions", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(30), courses: [course("x", "2026-12-04", 5, 3)] });
  assert.ok(r.unscheduled.length > 0);
  assert.match(r.warnings.join(" "), /did not fit/);
});

test("past exams are skipped with a warning", () => {
  const r = P.plan({ start: "2026-12-10", freeMinutes: everyDay(120), courses: [course("old", "2026-12-01", 2)] });
  assert.deepStrictEqual(r.days, {});
  assert.match(r.warnings[0], /passed/);
});

test("hard topics get more time than easy ones", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(600), courses: [
    { id: "c", name: "C", exam: "2026-12-25", topics: [{ id: "e", name: "easy", difficulty: 1 }, { id: "h", name: "hard", difficulty: 3 }] }] });
  const all = Object.values(r.days).flat();
  const mins = (id) => all.filter((s) => s.topic === id).reduce((n, s) => n + s.minutes, 0);
  assert.ok(mins("h") > mins("e") * 2);
});

test("nearer exam is scheduled first when time is tight", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(90), courses: [course("late", "2026-12-20", 3), course("soon", "2026-12-04", 1)] });
  assert.ok(!r.unscheduled.some((s) => s.course === "soon"));
});

test("progress counts done minutes", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(300), courses: [course("ai", "2026-12-12", 2)] });
  const first = Object.values(r.days).flat()[0];
  const p = P.progress(r, { [first.id]: true });
  assert.strictEqual(p.ai.done, first.minutes);
  assert.ok(p.ai.total > p.ai.done);
});

test("ics export is valid looking", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(300), courses: [course("db", "2026-12-08", 1)] });
  const ics = P.toICS(r, 18);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.trim().endsWith("END:VCALENDAR"));
  const events = ics.split("BEGIN:VEVENT").length - 1;
  assert.strictEqual(events, Object.values(r.days).flat().length);
  assert.match(ics, /DTSTART:20261201T180000/);
});

test("date helpers cross month ends", () => {
  assert.strictEqual(P.addDays("2026-12-31", 1), "2027-01-01");
  assert.strictEqual(P.diffDays("2026-02-27", "2026-03-02"), 3);
});

test("ids are unique", () => {
  const r = P.plan({ start: "2026-12-01", freeMinutes: everyDay(400), courses: [course("a", "2026-12-28", 4), course("b", "2026-12-29", 4)] });
  const ids = Object.values(r.days).flat().map((s) => s.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});
