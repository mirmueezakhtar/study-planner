(function () {
  "use strict";
  var KEY = "study-planner:v1";
  var COLORS = ["#3b82f6", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#db2777"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var $ = function (id) { return document.getElementById(id); };

  var state = load();

  function load() {
    try {
      var s = localStorage.getItem(KEY);
      if (s) return Planner.clean(JSON.parse(s), Planner.fmt(new Date()));
    } catch (e) { /* first run or bad data */ }
    return { courses: [], free: [180, 120, 120, 120, 120, 90, 180], done: {}, pins: {}, startHour: 17 };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  function today() { return Planner.fmt(new Date()); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function colorOf(courseId) {
    var i = state.courses.findIndex(function (c) { return c.id === courseId; });
    return COLORS[(i < 0 ? 0 : i) % COLORS.length];
  }
  function hours(m) { return m >= 60 ? (m / 60).toFixed(m % 60 ? 1 : 0) + " h" : m + " min"; }

  var current;
  function rebuild() {
    current = Planner.plan({ courses: state.courses, freeMinutes: state.free, start: today(), done: state.done, pins: state.pins });
    render();
  }

  var editing = null;   // id of the course in the form

  function sessionItem(s) {
    var li = el("li");
    li.style.setProperty("--c", colorOf(s.course));
    var box = el("input", { type: "checkbox", "aria-label": "Done: " + s.courseName + ", " + s.topicName });
    box.checked = !!s.done;
    box.addEventListener("change", function () {
      // the day matters: the next review is planned from here
      if (box.checked) state.done[s.id] = today(); else delete state.done[s.id];
      save(); rebuild();
    });
    var text = el("div");
    var title = el("div", { class: box.checked ? "done" : "" }, s.courseName + ": " + s.topicName);
    text.appendChild(title);
    text.appendChild(el("div", { class: "tag" }, s.kind + (s.part ? " " + s.part : "") + " · " + hours(s.minutes) + (s.pinned ? " · moved by you" : "")));
    li.appendChild(box); li.appendChild(text);
    if (!s.done) {
      var move = el("button", { class: "link", type: "button", "aria-label": "Move " + s.topicName + " to another day" }, "Move");
      move.addEventListener("click", function () {
        var day = el("input", { type: "date", min: today(), max: Planner.addDays(s.deadline, -1), "aria-label": "New day" });
        day.value = s.date;
        var ok = el("button", { type: "button", class: "small" }, "OK");
        ok.addEventListener("click", function () {
          if (!day.value || day.value < day.min || day.value > day.max) return alert("Pick a day from today up to the day before the exam.");
          state.pins[s.id] = day.value;
          save(); rebuild();
        });
        var box2 = el("div", { class: "move" });
        box2.appendChild(day); box2.appendChild(ok);
        if (s.pinned) {
          var auto = el("button", { type: "button", class: "link" }, "Automatic");
          auto.addEventListener("click", function () { delete state.pins[s.id]; save(); rebuild(); });
          box2.appendChild(auto);
        }
        move.replaceWith(box2);
        day.focus();
      });
      li.appendChild(move);
    }
    return li;
  }

  function render() {
    var t = today();
    $("today-title").textContent = "Today, " + new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
    var list = $("today-list");
    list.innerHTML = "";
    (current.days[t] || []).forEach(function (s) { list.appendChild(sessionItem(s)); });
    $("today-empty").hidden = !!(current.days[t] || []).length;

    var prog = $("progress");
    prog.innerHTML = "";
    var p = Planner.progress(current, state.done);
    state.courses.forEach(function (c) {
      var x = p[c.id];
      if (!x) return;
      var pct = Math.round((x.done / x.total) * 100);
      var left = Planner.diffDays(t, c.exam);
      prog.appendChild(el("div", null, c.name + ": " + pct + "% · " + (left < 0 ? "exam is over" : left === 0 ? "exam is today" : "exam in " + left + " day" + (left === 1 ? "" : "s"))));
      var bar = el("div", { class: "bar" });
      var fill = el("span");
      fill.style.width = pct + "%";
      fill.style.background = colorOf(c.id);
      bar.appendChild(fill);
      prog.appendChild(bar);
    });
    if (!state.courses.length) prog.appendChild(el("p", { class: "muted" }, "Add a course in the Courses tab to get a plan."));

    var warn = $("warnings");
    warn.innerHTML = "";
    current.warnings.forEach(function (w) { warn.appendChild(el("div", { class: "warning" }, w)); });

    var planEl = $("plan");
    planEl.innerHTML = "";
    Object.keys(current.days).sort().forEach(function (d) {
      var box = el("div", { class: "day" + (d === t ? " is-today" : "") });
      var total = current.days[d].reduce(function (n, s) { return n + s.minutes; }, 0);
      var parts = d.split("-");
      var date = new Date(+parts[0], parts[1] - 1, +parts[2]);
      box.appendChild(el("h4", null, date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " · " + hours(total)));
      var ul = el("ul", { class: "checklist" });
      current.days[d].forEach(function (s) { ul.appendChild(sessionItem(s)); });
      box.appendChild(ul);
      planEl.appendChild(box);
    });
    if (!Object.keys(current.days).length) planEl.appendChild(el("p", { class: "muted" }, "No sessions yet."));

    var cl = $("course-list");
    cl.innerHTML = "";
    state.courses.forEach(function (c) {
      var card = el("div", { class: "card course" });
      card.style.borderLeft = "4px solid " + colorOf(c.id);
      var info = el("div");
      info.appendChild(el("strong", null, c.name));
      info.appendChild(el("div", { class: "tag" }, "Exam " + c.exam + " · " + c.topics.length + " topics"));
      var ul = el("ul");
      c.topics.forEach(function (tp) { ul.appendChild(el("li", null, tp.name + ["", " (easy)", "", " (hard)"][tp.difficulty] + (tp.minutes ? ", " + hours(tp.minutes) : ""))); });
      info.appendChild(ul);
      var del = el("button", { class: "danger" }, "Remove");
      del.addEventListener("click", function () {
        if (!confirm("Remove " + c.name + "?")) return;
        state.courses = state.courses.filter(function (x) { return x.id !== c.id; });
        save(); rebuild();
      });
      var edit = el("button", { class: "secondary" }, "Edit");
      edit.addEventListener("click", function () { fillForm(c); });
      var buttons = el("div", { class: "buttons" });
      buttons.appendChild(edit); buttons.appendChild(del);
      card.appendChild(info); card.appendChild(buttons);
      cl.appendChild(card);
    });
  }

  function fillForm(c) {
    editing = c ? c.id : null;
    $("c-name").value = c ? c.name : "";
    $("c-exam").value = c ? c.exam : "";
    $("c-topics").value = c ? c.topics.map(Planner.formatTopic).join("\n") : "";
    $("form-title").textContent = c ? "Change " + c.name : "Add a course";
    $("c-save").textContent = c ? "Save changes" : "Add course";
    $("c-cancel").hidden = !c;
    $("form-error").textContent = "";
    if (c) { $("course-form").scrollIntoView({ block: "center" }); $("c-name").focus(); }
  }
  $("c-cancel").addEventListener("click", function () { fillForm(null); });
  $("course-form").addEventListener("submit", function (e) {
    e.preventDefault();
    try {
      var old = state.courses.find(function (c) { return c.id === editing; });
      var course = Planner.makeCourse($("c-name").value, $("c-exam").value, $("c-topics").value.split("\n"), old);
      if (course.exam <= today() && !(old && old.exam === course.exam)) throw new Error("Pick an exam date after today");
      if (old) state.courses[state.courses.indexOf(old)] = course; else state.courses.push(course);
    } catch (err) {
      $("form-error").textContent = err.message;
      return;
    }
    save(); fillForm(null); rebuild();
    show("plan");
  });

  $("share-btn").addEventListener("click", function () {
    if (!state.courses.length) return alert("Add a course first.");
    var url = location.href.split("#")[0] + "#courses=" + Planner.toShare(state.courses);
    var copied = function () { $("share-info").textContent = "Link copied. It holds the courses, exam dates and topics, not your progress."; };
    var show = function () { prompt("Copy this link:", url); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(copied, show); else show();
  });
  function readLink() {
    var m = /^#courses=([\w-]+)$/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, "", location.pathname);
    var courses;
    try { courses = Planner.fromShare(m[1]); } catch (e) { return alert("This link is damaged. Ask for a new one."); }
    if (!confirm("Add these courses to your plan?\n\n" + courses.map(function (c) { return c.name + ", exam " + c.exam + ", " + c.topics.length + " topics"; }).join("\n"))) return;
    state.courses = state.courses.concat(courses);
    save(); rebuild();
  }

  function buildFreeForm() {
    var f = $("free-form");
    f.innerHTML = "";
    DAYS.forEach(function (d, i) {
      var label = el("label", null, d);
      var input = el("input", { type: "number", min: "0", max: "960", step: "15" });
      input.value = state.free[i];
      input.addEventListener("change", function () {
        state.free[i] = Math.max(0, Math.min(960, Number(input.value) || 0));
        save(); rebuild();
      });
      label.appendChild(input);
      f.appendChild(label);
    });
    $("start-hour").value = state.startHour;
  }
  $("start-hour").addEventListener("change", function (e) {
    state.startHour = Math.max(0, Math.min(23, Number(e.target.value) || 0));
    save();
  });

  function download(name, text, type) {
    var a = el("a", { download: name });
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  $("ics-btn").addEventListener("click", function () {
    download("revision-plan.ics", Planner.toICS(current, state.startHour), "text/calendar");
  });
  $("export-btn").addEventListener("click", function () {
    download("study-planner-" + today() + ".json", JSON.stringify(state, null, 2), "application/json");
  });
  $("import-file").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;
    file.text().then(function (txt) {
      var data = Planner.clean(JSON.parse(txt), today());
      if (state.courses.length && !confirm("Replace your courses with the " + data.courses.length + " from the file?")) return;
      state = data; save(); buildFreeForm(); rebuild();
    }).catch(function () { alert("That file is not a study planner backup."); });
    e.target.value = "";
  });
  $("reset-btn").addEventListener("click", function () {
    if (confirm("Delete all courses and progress?")) { localStorage.removeItem(KEY); state = load(); buildFreeForm(); rebuild(); }
  });

  function show(tab) {
    document.querySelectorAll("nav button").forEach(function (b) { b.classList.toggle("active", b.dataset.tab === tab); });
    document.querySelectorAll("main > section").forEach(function (s) { s.hidden = s.id !== "tab-" + tab; });
  }
  document.querySelectorAll("nav button").forEach(function (b) {
    b.addEventListener("click", function () { show(b.dataset.tab); });
  });

  buildFreeForm();
  rebuild();
  readLink();
  if (!state.courses.length) show("courses");
  window.addEventListener("hashchange", readLink);
  // the app often stays open over night
  var day = today();
  document.addEventListener("visibilitychange", function () { if (!document.hidden && day !== today()) { day = today(); rebuild(); } });
  window.addEventListener("storage", function (e) { if (e.key === KEY) { state = load(); rebuild(); } });

  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
})();
