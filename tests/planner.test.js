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

const flat = (r) => Object.values(r.days).flat();
const base = { start: "2026-12-01", freeMinutes: everyDay(300) };

test("finished sessions do not come back the next day", () => {
  const courses = [course("os", "2026-12-28", 3)];
  const done = { "os:t0:learn": "2026-12-01" };
  const sameDay = P.plan({ ...base, courses, done });
  assert.ok(sameDay.days["2026-12-01"].some((s) => s.id === "os:t0:learn" && s.done));
  const next = P.plan({ ...base, start: "2026-12-02", courses, done });
  assert.ok(!flat(next).some((s) => s.id === "os:t0:learn"));
  assert.strictEqual(next.history.length, 1);
  assert.strictEqual(P.progress(next, done).os.done, 75);
});

test("the next review is counted from the day the last one was done", () => {
  const courses = [course("os", "2026-12-28", 1)];
  const r = P.plan({ ...base, start: "2026-12-05", courses, done: { "os:t0:learn": "2026-12-01", "os:t0:review 1": "2026-12-04" } });
  assert.strictEqual(flat(r).find((s) => s.kind === "review 2").date, "2026-12-07");
  const late = P.plan({ ...base, start: "2026-12-15", courses, done: { "os:t0:learn": "2026-12-01" } });
  assert.strictEqual(flat(late).find((s) => s.kind === "review 1").date, "2026-12-15");
});

test("a session longer than any day is split", () => {
  const r = P.plan({ ...base, freeMinutes: everyDay(50), courses: [course("a", "2026-12-28", 1, 3)] });
  const learn = flat(r).filter((s) => s.kind === "learn");
  assert.deepStrictEqual(learn.map((s) => [s.part, s.minutes]), [["1/3", 40], ["2/3", 40], ["3/3", 40]]);
  assert.strictEqual(r.unscheduled.length, 0);
  const review = flat(r).find((s) => s.kind === "review 1");
  assert.ok(review.date > learn[2].date);
});

test("moved sessions stay on their day", () => {
  const courses = [course("a", "2026-12-20", 2)];
  const r = P.plan({ ...base, courses, pins: { "a:t0:learn": "2026-12-04", "a:t1:learn": "2026-12-25" } });
  const learn = flat(r).filter((s) => s.kind === "learn");
  assert.deepStrictEqual([learn.find((s) => s.topic === "t0").date, learn.find((s) => s.topic === "t0").pinned], ["2026-12-04", true]);
  assert.ok(!learn.find((s) => s.topic === "t1").pinned, "a day after the exam is ignored");
  assert.ok(flat(r).filter((s) => s.topic === "t0" && s.kind !== "learn").every((s) => s.date > "2026-12-04"));
});

test("the last revision moves forward when the day before the exam is not free", () => {
  const free = everyDay(120);
  free[3] = 0; // 2026-12-09 is a Wednesday
  const r = P.plan({ ...base, freeMinutes: free, courses: [course("p", "2026-12-10", 1)] });
  assert.strictEqual(flat(r).find((s) => s.kind === "final").date, "2026-12-08");
});

test("topic lines", () => {
  assert.deepStrictEqual(P.parseTopic(" CPU scheduling ! 90m "), { name: "CPU scheduling", difficulty: 3, minutes: 90 });
  assert.deepStrictEqual(P.parseTopic("Files 20 min ~"), { name: "Files", difficulty: 1, minutes: 20 });
  assert.deepStrictEqual(P.parseTopic("Chapter 5"), { name: "Chapter 5", difficulty: 2 });
  for (const line of ["A", "A !", "A ~ 45m"]) assert.strictEqual(P.formatTopic(P.parseTopic(line)), line);
  const r = P.plan({ ...base, courses: [{ id: "c", name: "C", exam: "2026-12-20", topics: [{ id: "t", ...P.parseTopic("X 100m") }] }] });
  assert.strictEqual(flat(r).find((s) => s.kind === "learn").minutes, 100);
});

test("changing a course keeps the progress of topics with the same name", () => {
  const old = P.makeCourse("OS", "2026-12-20", ["A", "B !"]);
  const now = P.makeCourse("OS 2", "2026-12-21", ["New", "B", ""], old);
  assert.strictEqual(now.id, old.id);
  assert.strictEqual(now.topics[1].id, old.topics[1].id);
  assert.strictEqual(new Set([...now.topics, ...old.topics].map((t) => t.id)).size, 3);
  assert.throws(() => P.makeCourse("x", "2026-02-31", ["a"]), /date/);
  assert.throws(() => P.makeCourse("x", "2026-02-01", [" "]), /topic/);
});

test("share link", () => {
  const c = [P.makeCourse("اردو", "2026-12-20", ["نظم !", "Prose 30m"])];
  const back = P.fromShare(P.toShare(c));
  assert.deepStrictEqual(back.map((x) => [x.name, x.exam, x.topics.map(P.formatTopic)]), [["اردو", "2026-12-20", ["نظم !", "Prose 30m"]]]);
  assert.match(P.toShare(c), /^[\w-]+$/);
  assert.throws(() => P.fromShare("abc"));
});

test("old data and damaged backups", () => {
  const s = P.clean({ courses: [course("a", "2026-12-20", 1)], free: everyDay(60), done: { x: true } }, "2026-12-05");
  assert.deepStrictEqual([s.done, s.pins, s.startHour], [{ x: "2026-12-04" }, {}, 17]);
  for (const bad of [null, {}, { courses: [], free: [1] }, { courses: [{}], free: everyDay(1) }]) assert.throws(() => P.clean(bad, "2026-12-05"));
});

test("calendar: late sessions end on the next day, long lines are folded", () => {
  const c = { id: "c", name: "ڈیٹا بیس ".repeat(12), exam: "2026-12-03", topics: [{ id: "t", name: "x", difficulty: 3 }] };
  const ics = P.toICS(P.plan({ ...base, courses: [c] }), 23);
  assert.match(ics, /DTSTART:20261201T230000\r\nDTEND:20261202T010000/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});
