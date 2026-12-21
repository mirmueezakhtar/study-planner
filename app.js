(function () {
  "use strict";
  var KEY = "study-planner:v1";
  var COLORS = ["#3b82f6", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#db2777"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var $ = function (id) { return document.getElementById(id); };

  var state = load();

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.courses)) return s;
    } catch (e) { /* first run or bad data */ }
    return { courses: [], free: [180, 120, 120, 120, 120, 90, 180], done: {}, startHour: 17 };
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
    current = Planner.plan({ courses: state.courses, freeMinutes: state.free, start: today() });
    render();
  }

  function sessionItem(s) {
    var li = el("li");
    li.style.setProperty("--c", colorOf(s.course));
    var box = el("input", { type: "checkbox", "aria-label": "done" });
    box.checked = !!state.done[s.id];
    box.addEventListener("change", function () {
      if (box.checked) state.done[s.id] = true; else delete state.done[s.id];
      save(); render();
    });
    var text = el("div");
    var title = el("div", { class: box.checked ? "done" : "" }, s.courseName + ": " + s.topicName);
    text.appendChild(title);
    text.appendChild(el("div", { class: "tag" }, s.kind + " · " + hours(s.minutes)));
    li.appendChild(box); li.appendChild(text);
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
      prog.appendChild(el("div", null, c.name + ": " + pct + "% · exam in " + left + " day" + (left === 1 ? "" : "s")));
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
      c.topics.forEach(function (tp) { ul.appendChild(el("li", null, tp.name + ["", " (easy)", "", " (hard)"][tp.difficulty])); });
      info.appendChild(ul);
      var del = el("button", { class: "danger" }, "Remove");
      del.addEventListener("click", function () {
        if (!confirm("Remove " + c.name + "?")) return;
        state.courses = state.courses.filter(function (x) { return x.id !== c.id; });
        save(); rebuild();
      });
      card.appendChild(info); card.appendChild(del);
      cl.appendChild(card);
    });
  }

  $("course-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var exam = $("c-exam").value;
    if (exam <= today()) { alert("Pick an exam date after today."); return; }
    var topics = $("c-topics").value.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).map(function (l, i) {
      var d = 2;
      if (/!\s*$/.test(l)) d = 3; else if (/~\s*$/.test(l)) d = 1;
      return { id: "t" + i + Date.now().toString(36), name: l.replace(/\s*[!~]\s*$/, ""), difficulty: d };
    });
    if (!topics.length) { alert("Add at least one topic."); return; }
    state.courses.push({ id: Date.now().toString(36), name: $("c-name").value.trim(), exam: exam, topics: topics });
    save(); e.target.reset(); rebuild();
    show("plan");
  });

  function buildFreeForm() {
    var f = $("free-form");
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
    $("start-hour").addEventListener("change", function (e) {
      state.startHour = Math.max(0, Math.min(23, Number(e.target.value) || 0));
      save();
    });
  }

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
      var data = JSON.parse(txt);
      if (!Array.isArray(data.courses) || !Array.isArray(data.free)) throw new Error("bad");
      state = data; save(); rebuild();
    }).catch(function () { alert("That file is not a study planner backup."); });
    e.target.value = "";
  });
  $("reset-btn").addEventListener("click", function () {
    if (confirm("Delete all courses and progress?")) { localStorage.removeItem(KEY); state = load(); rebuild(); }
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
  if (!state.courses.length) show("courses");

  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
})();
