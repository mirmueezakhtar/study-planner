// Scheduling logic. No DOM here so it can be tested with `node --test`.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Planner = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Review gaps in days after the first study session. Classic spaced repetition
  // spacing, cut short when the exam comes first.
  var REVIEW_GAPS = [1, 3, 7, 14];
  // Minutes for the first pass, by difficulty 1 (easy) .. 3 (hard). Reviews take half.
  var FIRST_PASS = { 1: 45, 2: 75, 3: 120 };

  function parseDay(s) {
    var p = s.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function fmt(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(s, n) {
    var d = parseDay(s);
    d.setDate(d.getDate() + n);
    return fmt(d);
  }
  function diffDays(a, b) {
    return Math.round((parseDay(b) - parseDay(a)) / 86400000);
  }

  /*
   * plan({courses, freeMinutes, start, done, pins})
   *   courses: [{id, name, exam: "YYYY-MM-DD", topics: [{id, name, difficulty, minutes?}]}]
   *   freeMinutes: [sun, mon, ..., sat] minutes available per weekday
   *   start: "YYYY-MM-DD" first day to schedule
   *   done: {sessionId: "YYYY-MM-DD"} finished sessions and when
   *   pins: {sessionId: "YYYY-MM-DD"} sessions that the user moved to a day
   * returns {days: {date: [session]}, history: [session], unscheduled: [session], warnings: [string]}
   *
   * Greedy: build every open session with a preferred day, sort by deadline, then put each
   * one on the first day from its preferred day that still has time. Earliest deadline first
   * keeps near exams from being starved by far ones.
   */
  function plan(input) {
    var start = input.start, free = input.freeMinutes, done = input.done || {}, pins = input.pins || {};
    var most = Math.max.apply(null, free);
    var open = [], history = [], warnings = [];

    // Adds one session, in parts if it is longer than the longest day. Returns the day it was
    // finished on, or null while something is still open.
    function add(c, t, kind, preferred, minutes) {
      var parts = most >= 30 ? Math.ceil(minutes / most) : 1, finished = "";
      for (var i = 0; i < parts; i++) {
        var s = { course: c.id, courseName: c.name, topic: t ? t.id : null, topicName: t ? t.name : "Full revision / past paper",
          kind: kind, part: parts > 1 ? i + 1 + "/" + parts : "", preferred: preferred, deadline: c.exam,
          minutes: Math.round(((i + 1) * minutes) / parts) - Math.round((i * minutes) / parts) };
        s.id = c.id + ":" + (t ? t.id : "final") + ":" + kind + (i ? ":" + (i + 1) : "");
        var when = done[s.id] === true ? addDays(start, -1) : done[s.id];
        if (when) {
          s.done = when;
          history.push(s);
          if (finished !== null && when > finished) finished = when;
        } else {
          open.push(s);
          finished = null;
        }
      }
      return finished;
    }

    input.courses.forEach(function (c) {
      var daysLeft = diffDays(start, c.exam);
      var over = daysLeft <= 0;
      if (over) warnings.push(c.name + ": exam date is today or already passed, skipped");
      else if (!c.topics.length) warnings.push(c.name + ": no topics added");
      var toLearn = c.topics.filter(function (t) { return !done[c.id + ":" + t.id + ":learn"]; });
      // spread first passes over the first ~60% of the time so reviews fit after them
      var learnWindow = Math.max(1, Math.floor(daysLeft * 0.6));
      var before = open.length;
      c.topics.forEach(function (t) {
        var d = Math.min(3, Math.max(1, t.difficulty || 2));
        var minutes = t.minutes || FIRST_PASS[d];
        var i = Math.max(0, toLearn.indexOf(t));
        var at = addDays(start, Math.floor((i * learnWindow) / Math.max(1, toLearn.length)));
        at = add(c, t, "learn", at, minutes) || at;
        REVIEW_GAPS.forEach(function (gap, k) {
          // easy topics skip the last review
          if (d === 1 && k === REVIEW_GAPS.length - 1) return;
          at = addDays(at, gap);
          if (at < start) at = start;     // a review that was missed is due now
          if (at >= c.exam && !done[c.id + ":" + t.id + ":review " + (k + 1)]) return;
          at = add(c, t, "review " + (k + 1), at, Math.max(15, Math.round(minutes / 2))) || at;
        });
      });
      // last day before the exam: a mock paper / full revision block
      add(c, null, "final", addDays(c.exam, -1), 90);
      if (over) open.length = before;
    });

    open.sort(function (a, b) {
      return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.preferred < b.preferred ? -1 : a.preferred > b.preferred ? 1 : 0;
    });

    var used = {}, days = {}, last = {}, unscheduled = [];
    function put(s, day) {
      used[day] = (used[day] || 0) + s.minutes;
      s.date = day;
      (days[day] = days[day] || []).push(s);
      var key = s.course + ":" + s.topic;
      if (s.topic && !(last[key] > day)) last[key] = day;
    }
    function fits(s, day) {
      return (used[day] || 0) + s.minutes <= (free[parseDay(day).getDay()] || 0);
    }
    // what was finished today still counts for today
    history = history.filter(function (s) {
      if (s.done !== start) return true;
      put(s, start);
      return false;
    });
    // moved by hand: this day it is, also when it gets full
    open = open.filter(function (s) {
      var pin = pins[s.id];
      if (!pin || pin < start || pin >= s.deadline) return true;
      s.pinned = true;
      put(s, pin);
      return false;
    });
    open.forEach(function (s) {
      var day = s.preferred < start ? start : s.preferred;
      if (s.kind === "final") {
        // no time on the last day? then as late as possible before it
        while (day >= start && !fits(s, day)) day = addDays(day, -1);
        return day >= start ? put(s, day) : unscheduled.push(s);
      }
      var after = last[s.course + ":" + s.topic];
      if (after && s.kind !== "learn" && day <= after) day = addDays(after, 1);
      while (day < s.deadline && !fits(s, day)) day = addDays(day, 1);
      if (day < s.deadline) return put(s, day);
      // a first pass can also come earlier than planned
      if (s.kind === "learn") {
        for (day = start; day < s.preferred; day = addDays(day, 1)) if (fits(s, day)) return put(s, day);
      }
      unscheduled.push(s);
    });

    if (unscheduled.length) {
      var mins = unscheduled.reduce(function (n, s) { return n + s.minutes; }, 0);
      warnings.push(unscheduled.length + " sessions (" + Math.round(mins / 6) / 10 + " h) did not fit. Add free time or drop some topics.");
    }
    return { days: days, history: history, unscheduled: unscheduled, warnings: warnings };
  }

  function progress(result, done) {
    var by = {};
    function count(s) {
      var p = by[s.course] = by[s.course] || { name: s.courseName, total: 0, done: 0 };
      p.total += s.minutes;
      if (s.done || done[s.id]) p.done += s.minutes;
    }
    Object.keys(result.days).forEach(function (d) { result.days[d].forEach(count); });
    (result.history || []).forEach(count);
    (result.unscheduled || []).forEach(count);
    return by;
  }

  // "CPU scheduling ! 90m" -> {name, difficulty: 3, minutes: 90}
  function parseTopic(line) {
    var t = { name: line.trim(), difficulty: 2 };
    for (var m; (m = /\s*(?:([!~])|\s(\d+)\s*(?:m|min))$/.exec(t.name)); ) {
      if (m[1]) t.difficulty = m[1] === "!" ? 3 : 1;
      else t.minutes = Math.min(600, Math.max(15, Number(m[2])));
      t.name = t.name.slice(0, m.index);
    }
    return t;
  }
  function formatTopic(t) {
    return t.name + ["", " ~", "", " !"][t.difficulty || 2] + (t.minutes ? " " + t.minutes + "m" : "");
  }

  // Courses as text for a link. Progress and free time stay private.
  function toShare(courses) {
    var text = JSON.stringify(courses.map(function (c) { return [c.name, c.exam, c.topics.map(formatTopic)]; }));
    var bytes = new TextEncoder().encode(text), bin = "";
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromShare(code) {
    var bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    var list = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, function (c) { return c.charCodeAt(0); })));
    if (!Array.isArray(list)) throw new Error("not a plan");
    return list.map(function (c) { return makeCourse(String(c[0]), String(c[1]), c[2].map(String)); });
  }

  // A course from the form. With old, topics that keep their name keep their progress.
  function makeCourse(name, exam, lines, old) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exam) || fmt(parseDay(exam)) !== exam) throw new Error("The exam date is not valid");
    var used = {}, stamp = Math.random().toString(36).slice(2, 9);
    var topics = lines.map(parseTopic).filter(function (t) { return t.name; }).map(function (t, i) {
      var same = old && old.topics.find(function (o) { return o.name === t.name && !used[o.id]; });
      t.id = same ? same.id : "t" + i + stamp;
      used[t.id] = true;
      return t;
    });
    if (!name.trim()) throw new Error("The course needs a name");
    if (!topics.length) throw new Error("Add at least one topic");
    return { id: old ? old.id : "c" + stamp, name: name.trim(), exam: exam, topics: topics };
  }

  // Checks a backup or the saved data and fills in what older versions did not have.
  function clean(data, today) {
    if (!data || !Array.isArray(data.courses) || !Array.isArray(data.free) || data.free.length !== 7) throw new Error("This is not a study planner backup");
    var done = {};
    Object.keys(data.done || {}).forEach(function (k) {
      done[k] = typeof data.done[k] === "string" ? data.done[k] : addDays(today, -1);
    });
    return {
      courses: data.courses.map(function (c) {
        if (!c || !c.id || typeof c.name !== "string" || !Array.isArray(c.topics)) throw new Error("The backup is damaged");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(c.exam)) throw new Error("The backup is damaged");
        return c;
      }),
      free: data.free.map(function (n) { return Math.max(0, Math.min(960, Number(n) || 0)); }),
      done: done, pins: data.pins || {}, startHour: data.startHour == null ? 17 : Number(data.startHour) || 0,
    };
  }

  // RFC 5545 calendar. One all-day-free event per session at the given start hour.
  function toICS(result, startHour) {
    var h = startHour == null ? 17 : startHour;
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//study-planner//EN", "CALSCALE:GREGORIAN"];
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    Object.keys(result.days).sort().forEach(function (d) {
      var t = h * 60;
      result.days[d].forEach(function (s) {
        if (s.done) return;
        var from = local(d, t);
        t += s.minutes;
        lines.push("BEGIN:VEVENT", "UID:" + s.id.replace(/[^\w:-]/g, "-") + "@study-planner", "DTSTAMP:" + stamp,
          "DTSTART:" + from, "DTEND:" + local(d, t),
          "SUMMARY:" + esc(s.courseName + ": " + s.topicName + " (" + s.kind + (s.part ? " " + s.part : "") + ")"), "END:VEVENT");
      });
    });
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  // minutes after midnight can go over into the next day
  function local(day, minutes) {
    var over = Math.floor(minutes / 1440);
    return addDays(day, over).replace(/-/g, "") + "T" + pad(Math.floor(minutes / 60) % 24) + pad(minutes % 60) + "00";
  }
  // a line may have 75 bytes, the rest goes on the next line after a space
  function fold(line) {
    var out = "", size = 0;
    Array.from(line).forEach(function (c) {
      var n = new TextEncoder().encode(c).length;
      if (size + n > 74) { out += "\r\n "; size = 1; }
      out += c;
      size += n;
    });
    return out;
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function esc(s) { return s.replace(/[\\;,]/g, function (c) { return "\\" + c; }).replace(/\n/g, "\\n"); }

  return { plan: plan, progress: progress, toICS: toICS, addDays: addDays, diffDays: diffDays, fmt: fmt, parseTopic: parseTopic, formatTopic: formatTopic,
    makeCourse: makeCourse, toShare: toShare, fromShare: fromShare, clean: clean, REVIEW_GAPS: REVIEW_GAPS };
});
