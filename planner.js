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
   * plan({courses, freeMinutes, start})
   *   courses: [{id, name, exam: "YYYY-MM-DD", topics: [{id, name, difficulty}]}]
   *   freeMinutes: [sun, mon, ..., sat] minutes available per weekday
   *   start: "YYYY-MM-DD" first day to schedule
   * returns {days: {date: [session]}, unscheduled: [session], warnings: [string]}
   *
   * Greedy: build every session with the latest acceptable day (the day before the
   * exam) and a preferred day, sort by deadline, then put each one on the first day
   * from its preferred day that still has time. Earliest deadline first keeps near
   * exams from being starved by far ones.
   */
  function plan(input) {
    var start = input.start;
    var free = input.freeMinutes;
    var sessions = [];
    var warnings = [];

    input.courses.forEach(function (c) {
      var daysLeft = diffDays(start, c.exam);
      if (daysLeft <= 0) {
        warnings.push(c.name + ": exam date is today or already passed, skipped");
        return;
      }
      var topics = c.topics.slice();
      if (!topics.length) warnings.push(c.name + ": no topics added");
      // spread first passes over the first ~60% of the time so reviews fit after them
      var learnWindow = Math.max(1, Math.floor(daysLeft * 0.6));
      topics.forEach(function (t, i) {
        var d = Math.min(3, Math.max(1, t.difficulty || 2));
        var firstOffset = Math.floor((i * learnWindow) / Math.max(1, topics.length));
        var minutes = FIRST_PASS[d];
        var first = addDays(start, firstOffset);
        sessions.push(session(c, t, "learn", first, c.exam, minutes));
        var offset = firstOffset;
        REVIEW_GAPS.forEach(function (gap, k) {
          offset += gap;
          if (offset >= daysLeft) return;
          // easy topics skip the last review
          if (d === 1 && k === REVIEW_GAPS.length - 1) return;
          sessions.push(session(c, t, "review " + (k + 1), addDays(start, offset), c.exam, Math.round(minutes / 2)));
        });
      });
      // last day before the exam: a mock paper / full revision block
      sessions.push({ course: c.id, courseName: c.name, topic: null, topicName: "Full revision / past paper",
        kind: "final", preferred: addDays(c.exam, -1), deadline: c.exam, minutes: 90 });
    });

    sessions.sort(function (a, b) {
      return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.preferred < b.preferred ? -1 : 1;
    });

    var used = {};
    var days = {};
    var unscheduled = [];
    sessions.forEach(function (s) {
      var day = s.preferred < start ? start : s.preferred;
      while (day < s.deadline) {
        var cap = free[parseDay(day).getDay()] || 0;
        if ((used[day] || 0) + s.minutes <= cap) {
          used[day] = (used[day] || 0) + s.minutes;
          s.date = day;
          s.id = s.course + ":" + (s.topic || "final") + ":" + s.kind;
          (days[day] = days[day] || []).push(s);
          return;
        }
        day = addDays(day, 1);
      }
      unscheduled.push(s);
    });

    if (unscheduled.length) {
      var mins = unscheduled.reduce(function (n, s) { return n + s.minutes; }, 0);
      warnings.push(unscheduled.length + " sessions (" + Math.round(mins / 60) + " h) did not fit. Add free time or drop some topics.");
    }
    return { days: days, unscheduled: unscheduled, warnings: warnings };
  }

  function session(c, t, kind, preferred, deadline, minutes) {
    return { course: c.id, courseName: c.name, topic: t.id, topicName: t.name, kind: kind,
      preferred: preferred, deadline: deadline, minutes: minutes };
  }

  function progress(result, done) {
    var by = {};
    Object.keys(result.days).forEach(function (d) {
      result.days[d].forEach(function (s) {
        var p = by[s.course] = by[s.course] || { name: s.courseName, total: 0, done: 0 };
        p.total += s.minutes;
        if (done[s.id]) p.done += s.minutes;
      });
    });
    return by;
  }

  // RFC 5545 calendar. One all-day-free event per session at the given start hour.
  function toICS(result, startHour) {
    var h = startHour == null ? 17 : startHour;
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//study-planner//EN", "CALSCALE:GREGORIAN"];
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    Object.keys(result.days).sort().forEach(function (d) {
      var t = h * 60;
      result.days[d].forEach(function (s) {
        var startT = d.replace(/-/g, "") + "T" + pad(Math.floor(t / 60)) + pad(t % 60) + "00";
        t += s.minutes;
        var endT = d.replace(/-/g, "") + "T" + pad(Math.floor(t / 60) % 24) + pad(t % 60) + "00";
        lines.push("BEGIN:VEVENT", "UID:" + s.id.replace(/[^\w:-]/g, "") + "@study-planner", "DTSTAMP:" + stamp,
          "DTSTART:" + startT, "DTEND:" + endT,
          "SUMMARY:" + esc(s.courseName + ": " + s.topicName + " (" + s.kind + ")"), "END:VEVENT");
      });
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  function pad(n) { return String(n).padStart(2, "0"); }
  function esc(s) { return s.replace(/[\\;,]/g, function (c) { return "\\" + c; }).replace(/\n/g, "\\n"); }

  return { plan: plan, progress: progress, toICS: toICS, addDays: addDays, diffDays: diffDays, fmt: fmt, REVIEW_GAPS: REVIEW_GAPS };
});
