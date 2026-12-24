"use strict";
{
  const $ = (i) => document.getElementById(i),
    esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, 0) + "-" + String(d.getDate()).padStart(2, 0);
  const D = (s) => {
      const [a, b, c] = s.split("-");
      return new Date(a, b - 1, c);
    },
    add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const fmt = (s, o) => D(s).toLocaleDateString("en-GB", o || { weekday: "short", day: "numeric", month: "short" });
  const mon = (d) => add(d, -((d.getDay() + 6) % 7));
  /* what the bot keeps in the Sheet, turned into lectures */
  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"];
  const hm = (v) => {
    const m = /^\s*(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(?:([ap])\.?m\.?)?\s*$/i.exec(v || "");
    if (!m) return "";
    let h = +m[1];
    const p = (m[3] || "").toLowerCase();
    if (p == "p" && h < 12) h += 12;
    if (p == "a" && h == 12) h = 0;
    return h < 24 && m[2] < 60 ? String(h).padStart(2, 0) + ":" + m[2] : "";
  };
  const dayOf = (v) => {
    v = String(v || "").trim();
    let m;
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return v;
    if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(v)))
      return `${m[3].length == 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, 0)}-${m[1].padStart(2, 0)}`;
    return "";
  };
  const bat_ = (v) =>
    String(v || "")
      .trim()
      .replace(/\s*\(?\bB\s?([12])\)?$/i, " B$1")
      .trim();
  const norm = (v) =>
      String(v || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .replace("BSC", ""),
    mk = (sub, bat) => norm(sub) + "|" + norm(bat);
  let W = [],
    L = [],
    P = [],
    SRCS = {},
    WAIT = [],
    cache = new Map(),
    HUES = {};
  /* chalk colours, one for each subject in the timetable */
  const CHALK = [250, 82, 315, 150, 28, 195, 118, 350],
    tint = (sub) => `--hue:${HUES[norm(sub)] ?? 160}`,
    dot = (sub) => `<i class="dot" style="${tint(sub)}"></i>`;
  const digest = () => {
    const d = Store.status().data;
    if (!d) return;
    W = DAYS.map(() => []);
    d.weekly.forEach((r) => {
      const w = DAYS.indexOf(
          String(r[0] || "")
            .trim()
            .toLowerCase()
            .slice(0, 3),
        ),
        a = hm(r[1]),
        b = hm(r[2]);
      if (w >= 0 && a && b > a && r[3]) W[w].push([a, b, r[3].trim(), bat_(r[4]), (r[5] || "").trim()]);
    });
    W.forEach((x) => x.sort());
    L = d.log
      .map((r) => ({
        d: dayOf(r[0]),
        sub: (r[2] || "").trim(),
        h: hm(r[3]),
        e: hm(r[4]),
        room: (r[5] || "").trim(),
        bat: bat_(r[6]),
        t: (r[7] || "").trim(),
      }))
      .filter((r) => r.d && r.sub);
    L.sort((a, b) => (a.d + a.h < b.d + b.h ? -1 : a.d + a.h > b.d + b.h ? 1 : 0));
    try {
      P = JSON.parse(d.pauses).map(([a, b]) => [Date.parse(a), b ? Date.parse(b) : Infinity]);
    } catch {
      P = [];
    }
    SRCS = Object.fromEntries(d.added);
    WAIT = d.waiting
      .map((r) => ({ d: dayOf(r[0]), x: [hm(r[1]), hm(r[2]), r[3], bat_(r[4]), r[5]] }))
      .filter((r) => r.d && r.x[0] && r.x[1]);
    HUES = Object.fromEntries(
      [...new Set([...W.flat().map((x) => x[2]), ...WAIT.map((x) => x.x[2]), ...L.map((x) => x.sub)].map(norm))].map((s, i) => [
        s,
        CHALK[i % CHALK.length],
      ]),
    );
    cache.clear();
  };
  /* a day the bot has already added is what it added, answered or not; other days follow the Weekly tab */
  const day = (s) => {
    if (cache.has(s)) return cache.get(s);
    let q = W[(D(s).getDay() + 6) % 7] || [];
    if (SRCS[s]) {
      const m = new Map();
      L.filter((r) => r.d == s && r.h && r.e).forEach((r) => m.set(r.h, [r.h, r.e, r.sub, r.bat, r.room]));
      WAIT.filter((r) => r.d == s).forEach((r) => m.set(r.x[0], r.x));
      if (m.size || SRCS[s] == "upload") q = [...m.values()].sort();
    }
    const l = q.map(([a, b, sub, bat, room]) => ({ date: s, start: a, end: b, sub, bat, room, key: s + "|" + a }));
    cache.set(s, l);
    return l;
  };
  const paused = (l) => {
    const a = +at(l.date, l.start),
      b = +at(l.date, l.end);
    return P.some((p) => p[0] <= a && b <= p[1]);
  };
  const live = (s) => day(s).filter((l) => !paused(l)),
    off = (s) => {
      const l = day(s),
        n = +at(s, "12:00");
      return l.length ? l.every(paused) : P.some((p) => p[0] <= n && n < p[1]);
    };
  /* what this page keeps */
  const pk = (l) => `plan|${l.key}|${mk(l.sub, l.bat)}`,
    plan = (l) => Store.rows()[pk(l)]?.text || "",
    setPlan = (l, t) => Store.put(pk(l), { type: "Plan", date: l.date, time: l.start, cls: l.bat + " " + l.sub, text: t });
  const items = () =>
    Object.entries(Store.rows())
      .filter(
        ([k, x]) =>
          /^reminder\|\d+$/.test(k) && x.done != "Deleted" && /^\d{4}-\d\d-\d\d$/.test(x.date) && /^\d\d:\d\d$/.test(x.time),
      )
      .map(([k, x]) => ({ i: +k.slice(9), t: x.text, d: x.date, h: x.time, ok: x.done == "Yes" }));
  const addItem = (t, d, h) => {
      const i = Date.now();
      Store.put("reminder|" + i, { type: "Reminder", date: d, time: h, text: t, done: "" });
      return i;
    },
    markItem = (i, done) => Store.put("reminder|" + i, { done });
  const glasses = (s) => Math.max(0, parseInt(Store.rows()["water|" + s]?.text) || 0),
    noteText = () => Store.rows().note?.text || "";
  const last = (sub, bat, before = "9") => L.filter((r) => mk(r.sub, r.bat) == mk(sub, bat) && r.d + "|" + r.h < before).pop();
  const other = (b) => (/ B1$/.test(b) ? b.replace(/1$/, "2") : / B2$/.test(b) ? b.replace(/2$/, "1") : null);
  const following = (l) => {
    for (let i = 0; i < 60; i++) {
      const s = iso(add(D(l.date), i));
      if (off(s)) continue;
      const f = live(s).find((x) => mk(x.sub, x.bat) == mk(l.sub, l.bat) && x.key > l.key);
      if (f) return f;
    }
  };

  let seen = "";
  const now = () => new Date();
  const at = (s, t) => {
    const d = D(s),
      [h, m] = t.split(":");
    d.setHours(h, m);
    return d;
  };
  const nextUp = () => nextFrom(now());
  const nextFrom = (n) => {
    for (let i = 0, s = iso(n); i < 60; i++, s = iso(add(D(s), 1)))
      if (!off(s)) {
        const f = live(s).find((l) => at(l.date, l.end) > n);
        if (f) return f;
      }
  };
  const left = (ms) => {
    const m = Math.max(0, Math.ceil(ms / 6e4)),
      d = Math.floor(m / 1440),
      h = Math.floor((m % 1440) / 60);
    return d ? d + (d == 1 ? " day " : " days ") + h + " h" : h ? h + " h " + (m % 60) + " min" : m + " min";
  };
  const wk = (s) => [0, 1, 2, 3, 4, 5].map((i) => iso(add(s, i))),
    has = (l) => plan(l).trim();

  const I = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`,
    CK = I('<path d="M5 12l5 5 9-10"/>'),
    X = I('<path d="M6 6l12 12M18 6L6 18"/>'),
    LT = I('<path d="M15 18l-6-6 6-6"/>'),
    RT = I('<path d="M9 18l6-6-6-6"/>'),
    PL = I('<path d="M7 4l13 8-13 8z"/>'),
    PA = I('<path d="M8 5v14M16 5v14"/>');
  const num = (h) => +h.slice(0, 2) + h.slice(3) / 60;
  const ROW = 44; // height of one list row, the same as .r in the styles
  /* lists */
  const entries = (s) => {
    const n = now(),
      A = [
        ...live(s).map((l) => ({ h: l.start, l })),
        ...items()
          .filter((x) => x.d == s)
          .map((x) => ({ h: x.h, x })),
      ];
    live(s).forEach((l, i, q) => {
      if (i && at(s, l.start) - at(s, q[i - 1].end) >= 27e5) A.push({ h: q[i - 1].end, f: `Free ${q[i - 1].end} to ${l.start}` });
    });
    return A.sort((a, b) => (a.h < b.h ? -1 : 1));
  };
  const lrow = (l) => {
    const n = now(),
      run = at(l.date, l.start) <= n && at(l.date, l.end) > n;
    return `<button class="r ${run ? "now" : ""}" data-go="${l.key}"><span class="t">${l.start}</span><span class="x">${dot(l.sub)}${esc(l.bat)} ${esc(l.sub)}</span><span class="s">${at(l.date, l.end) <= n ? "Done" : run ? "Now" : has(l) ? "Planned" : "No plan"}</span></button>`;
  };
  const rrow = (x, full, short) => {
    const when = short && x.d != iso(now()) ? fmt(x.d, { day: "numeric", month: "short" }) : x.h;
    return `<div class="r ${x.ok ? "ok" : ""}"><span class="t ${!x.ok && at(x.d, x.h) < now() ? "warn" : ""}">${when}</span><span class="x" title="${esc(x.t)}">${esc(x.t)}${full ? ` <small>${fmt(x.d)}</small>` : ""}</span><button class="ck" data-ck="${+x.i}" aria-pressed="${!!x.ok}" aria-label="Done: ${esc(x.t)}"><span class="box">${CK}</span></button>${full ? `<button class="ck" data-del="${+x.i}" aria-label="Delete ${esc(x.t)}">${X}</button>` : ""}</div>`;
  };
  const erow = (a) => (a.f ? `<div class="r free">${a.f}</div>` : a.x ? rrow(a.x) : lrow(a.l));
  /* popups */
  const dlg = $("dlg");
  let st = [];
  const per = (extra = 0) => Math.max(2, Math.min(9, Math.floor((innerHeight - 210 - extra) / ROW)));
  const paged = (v, a, extra, none) => {
    const n = per(extra),
      P = Math.max(1, Math.ceil(a.length / n));
    v.p = Math.min(v.p || 0, P - 1);
    return {
      h: a.slice(v.p * n, v.p * n + n).join("") || `<p class="s" style="padding:12px 0">${none}</p>`,
      f:
        P > 1
          ? `<button class="btn sq" data-pg="-1" aria-label="Previous page" ${v.p ? "" : "disabled"}>${LT}</button><span class="s">${v.p + 1} of ${P}</span><button class="btn sq" data-pg="1" aria-label="Next page" ${v.p < P - 1 ? "" : "disabled"}>${RT}</button>`
          : "",
    };
  };
  const V = {
    day: (v) => {
      const s = v.a || iso(now()),
        q = paged(v, entries(s).map(erow), 0, "Nothing planned");
      return [
        fmt(s, { weekday: "long", day: "numeric", month: "long" }),
        (off(s) ? `<p class="s" style="margin-bottom:8px">Lectures paused</p>` : "") +
          q.h +
          `<div class="ft">${q.f}<span class="g"></span><button class="btn main" data-open="add" data-a="${s}">Add reminder</button></div>`,
      ];
    },
    cal: (v) => {
      const n = now(),
        t = iso(n);
      v.m ??= 0;
      const cm = new Date(n.getFullYear(), n.getMonth() + v.m, 1),
        f = mon(cm),
        z = new Date(cm.getFullYear(), cm.getMonth() + 1, 0),
        N = Math.ceil((Math.round((z - f) / 864e5) + 1) / 7) * 7;
      return [
        cm.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
        `<div id="mon">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<span>${x}</span>`).join("")}${Array.from(
          { length: N },
          (_, i) => {
            const d = add(f, i),
              s = iso(d),
              l = live(s),
              r = items().filter((x) => x.d == s && !x.ok);
            return `<button class="cell ${d.getMonth() != cm.getMonth() ? "out" : ""} ${off(s) ? "of" : ""} ${s == t ? "td" : ""}" data-open="day" data-a="${s}" aria-label="${fmt(s)}, ${off(s) ? "day off" : l.length + " lectures"}, ${r.length} reminders"><span>${d.getDate()}</span>${l.length ? `<small>${l.length} ${l.length == 1 ? "lecture" : "lectures"}</small>` : off(s) && day(s).length ? "<small>Paused</small>" : ""}<span class="dots">${l.map((x) => `<i style="${tint(x.sub)}"></i>`).join("")}${r.map(() => `<i class="m"></i>`).join("")}</span></button>`;
          },
        ).join("")}</div>`,
        `<button class="btn sq" data-m="-1" aria-label="Previous month">${LT}</button><button class="btn sq" data-m="1" aria-label="Next month">${RT}</button>`,
      ];
    },
    lec: (v) => {
      const l = day(v.a.slice(0, 10)).find((x) => x.key == v.a);
      if (!l) return ["Lecture", `<p class="s">This lecture is no longer in the timetable.</p>`];
      const r = last(l.sub, l.bat, l.key),
        o = other(l.bat),
        q = o && last(l.sub, o, l.key);
      return [
        `${esc(l.bat)} ${esc(l.sub)}<small>${fmt(l.date)}, ${l.start} to ${l.end}, room ${esc(l.room)}</small>`,
        `<div class="two"><div><p class="s">Last time${r ? ", " + fmt(r.d) : ""}</p><p>${r ? esc(r.t || "Left blank") : "Nothing logged"}</p></div>${o ? `<div><p class="s">${esc(o.slice(-2))} has reached</p><p>${q ? esc(q.t || "Left blank") : "Nothing logged"}</p></div>` : ""}</div><label for="plan">Plan for this lecture</label><textarea id="plan" rows="2" placeholder="What will you cover">${esc(plan(l))}</textarea><div class="ft">${q && q.t ? `<button class="btn" data-use>Use ${o.slice(-2)}'s topic</button>` : ""}<button class="btn" data-mv ${has(l) ? "" : "disabled"}>Move to next</button>${v.u ? `<button class="btn" data-undo>Undo</button>` : ""}</div><p class="s" role="status" id="msg" style="min-height:20px;margin-top:8px">${v.msg || ""}</p>`,
      ];
    },
    turf: (v) => {
      const m = turf(),
        n = m.reduce((s, x) => s + x.n, 0),
        q = paged(
          v,
          m.map(
            (x) =>
              `<div class="r"><span class="x">${dot(x.sub)}${esc(x.sub)}</span><span class="s">${x.n} ${x.n == 1 ? "building" : "buildings"}</span></div>`,
          ),
          200,
          "Teach your first lecture to take a building",
        );
      return [
        `Your turf, ${n} ${n == 1 ? "building" : "buildings"}`,
        `${q.h}<p class="s" style="margin-top:12px">Every lecture you teach takes a building on the map, in the colour of its subject. Drag the map to look around, zoom with the wheel or two fingers, or drag the arrow to look ahead in your day.</p><p class="s keys"><kbd>V</kbd> voice <kbd>P</kbd> plan <kbd>J</kbd> jobs <kbd>C</kbd> calendar <kbd>W</kbd> water <kbd>F</kbd> focus <kbd>+</kbd> <kbd>-</kbd> zoom <kbd>/</kbd> type</p><div class="ft">${q.f}<button class="btn" data-snd aria-pressed="${snd}">Sounds ${snd ? "on" : "off"}</button></div>`,
      ];
    },
    quests: (v) => {
      const q = paged(v, goals().map(goal), 40, "");
      return [
        "Side jobs",
        q.h +
          `<div class="ft">${q.f}<span class="g"></span><button class="btn" data-open="rem">All reminders</button><button class="btn main" data-open="add">New reminder</button></div>`,
      ];
    },
    rem: (v) => {
      const by = (a, b) => !!a.ok - !!b.ok || (a.d + a.h < b.d + b.h ? -1 : 1),
        q = paged(
          v,
          items()
            .sort(by)
            .map((x) => rrow(x, 1)),
          0,
          "Nothing to remember",
        );
      return [
        "Reminders",
        q.h + `<div class="ft">${q.f}<span class="g"></span><button class="btn main" data-open="add">New reminder</button></div>`,
      ];
    },
    add: (v) => [
      "New reminder",
      `<div id="add"><label for="it">Remind me to</label><input id="it" required maxlength="80" placeholder="Collect OOP journals"><div class="two" style="margin-top:12px"><div><label for="id">Day</label><input type="date" id="id" required value="${v.a || iso(now())}"></div><div><label for="im">Time</label><input type="time" id="im" required value="17:00"></div></div><button class="btn main" data-new>Add reminder</button></div>`,
    ],
    classes: (v) => {
      const n = now(),
        G = {};
      W.flat().forEach(([, , sub, bat]) => {
        const c = bat.replace(/ B[12]$/, ""),
          lab = c != bat;
        (G[c + "|" + sub + "|" + lab] ??= { c, sub, lab, b: new Set() }).b.add(bat);
      });
      const R = Object.values(G).map((g) => {
        let nx;
        for (let i = 0, s = iso(n); i < 60 && !nx; i++, s = iso(add(D(s), 1)))
          nx = live(s).find((l) => l.sub == g.sub && g.b.has(l.bat) && at(l.date, l.start) > n);
        const t = [...g.b]
          .sort()
          .map((b) => {
            const r = last(g.sub, b);
            return (g.lab ? b.slice(-2) + ": " : "") + (r ? r.t || "left blank" : "no notes");
          })
          .join("  ");
        return `<button class="r two_" ${nx ? `data-go="${nx.key}"` : "disabled"}><span class="x">${dot(g.sub)}${esc(g.c)} ${esc(g.sub)}${g.lab && G[g.c + "|" + g.sub + "|false"] ? " lab" : ""} <small>${nx ? "next " + fmt(nx.date, { day: "numeric", month: "short" }) : "not planned"}</small><br><small>${esc(t)}</small></span></button>`;
      });
      let q;
      if (innerWidth >= 640 && per() >= 5) q = { h: R.join("") || `<p class="s">The Weekly tab is empty</p>`, f: "" };
      else q = paged(v, R, Math.floor(innerHeight / 6), "The Weekly tab is empty");
      return [
        "Classes",
        `<div class="cls">${q.h}</div><div class="ft">${q.f}<span class="g"></span><button class="btn" data-open="log">What you covered</button></div>`,
      ];
    },
    log: (v) => {
      const w = (v.q || "").toLowerCase().split(/[ ,]+/).filter(Boolean),
        R = L.filter((r) => w.every((x) => [r.d, r.sub, r.bat, r.t].join(" ").toLowerCase().includes(x))).reverse(),
        q = paged(
          v,
          R.map(
            (r) =>
              `<div class="r"><span class="t" style="width:52px">${fmt(r.d, { day: "numeric", month: "short" })}</span><span class="x" title="${esc(r.t)}">${dot(r.sub)}${esc(r.bat)} ${esc(r.sub)} <small>${esc(r.t)}</small></span></div>`,
          ),
          76,
          "Nothing matches",
        );
      return [
        "What you covered",
        `<label for="q">Search class, subject or topic</label><input id="q" value="${esc(v.q || "")}" placeholder="FYIT OOP" style="margin-bottom:12px"><div>${q.h}</div><div class="ft">${q.f}</div>`,
      ];
    },
    note: () => [
      "Note",
      `<label for="note">Saved in your Sheet</label><textarea id="note" rows="6" placeholder="Anything to remember">${esc(noteText())}</textarea>`,
    ],
    sync: () => {
      const s = Store.status();
      return [
        "Google Sheet",
        `<p>${esc(s.error || (!s.signedIn ? "Signed out. What you see is the last copy on this device." : "Connected. The timetable is read again every minute."))}</p><p class="s" style="margin-top:4px">${s.unsaved ? s.unsaved + (s.unsaved == 1 ? " change is" : " changes are") + " waiting to be saved. " : ""}${s.data ? "Last read " + fmt(iso(new Date(s.data.at))) + " at " + new Date(s.data.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""}</p><div class="ft"><button class="btn main" data-si="0" ${s.ready ? "" : "disabled"}>${s.signedIn ? "Sign in again" : "Sign in"}</button><button class="btn" data-si="1" ${s.ready ? "" : "disabled"}>Other account</button><button class="btn" data-out>${v_out ? "Tap again to clear this device" + (s.unsaved ? ", unsaved changes too" : "") : "Sign out"}</button></div>`,
      ];
    },
  };
  let v_out = false;
  const draw = () => {
    const v = st[st.length - 1];
    if (!v) return;
    const [t, h, x] = V[v.n](v);
    dlg.classList.toggle("tone", v.n == "lec");
    if (v.n == "lec") dlg.style.cssText = tint(day(v.a.slice(0, 10)).find((l) => l.key == v.a)?.sub || "");
    else dlg.removeAttribute("style");
    dlg.innerHTML = `<div class="dh">${st.length > 1 ? `<button class="btn sq" data-back aria-label="Back">${LT}</button>` : ""}<h3 id="dt" tabindex="-1">${t}</h3>${x || ""}<button class="btn sq" data-x aria-label="Close">${X}</button></div>${h}`;
  };
  let press = null;
  document.addEventListener("pointerdown", (e) => (press = [e.clientX, e.clientY]), true);
  const open = (n, a) => {
    st.push({ n, a });
    draw();
    if (!dlg.open) {
      dlg.showModal();
      const r = dlg.getBoundingClientRect();
      if (press) dlg.style.transformOrigin = `${press[0] - r.left}px ${press[1] - r.top}px`;
      press = null;
    }
    $(n == "add" ? "it" : n == "log" ? "q" : "dt").focus();
  };
  const top_ = (n, a) => {
      st = [];
      open(n, a);
    },
    shut = () => {
      st = [];
      if (dlg.open) dlg.close();
    },
    back = () => {
      st.pop();
      if (st.length) draw();
      else shut();
    };
  dlg.addEventListener("close", () => {
    st = [];
    home();
  });
  dlg.addEventListener("cancel", (e) => {
    if (st.length > 1) {
      e.preventDefault();
      back();
    }
  });
  document.addEventListener("click", (e) => {
    if (e.target == dlg) {
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut();
      return;
    }
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset,
      v = st[st.length - 1];
    if ("x" in d) shut();
    else if ("back" in d) back();
    else if (d.open) (dlg.open ? open : top_)(d.open, d.a);
    else if (d.go) (dlg.open ? open : top_)("lec", d.go);
    else if (d.si) Store.signIn(d.si == "1");
    else if ("out" in d) {
      if (v_out) Store.signOut();
      else {
        v_out = true;
        draw();
      }
    } else if (d.pg) {
      v.p += +d.pg;
      draw();
    } else if (d.m) {
      v.m += +d.m;
      draw();
    } else if (d.d) {
      pick = d.d;
      home();
    } else if (d.w) {
      shown = +d.w ? iso(add(D(week()), +d.w)) : null;
      pick = shown;
      home();
    } else if ("new" in d) addNow();
    else if ("snd" in d) {
      snd = !snd;
      try {
        localStorage.setItem("dash-sound", snd ? "on" : "off");
      } catch {}
      beep([660, 880]);
      draw();
    } else if ("sip" in d) {
      drink(1);
      if (dlg.open) draw();
    } else if (d.ck || d.del) {
      if (d.ck) markItem(d.ck, items().find((x) => x.i == d.ck).ok ? "" : "Yes");
      else markItem(d.del, "Deleted");
      if (dlg.open) draw();
      home();
    } else if ("use" in d || "mv" in d || "undo" in d) {
      const l = day(v.a.slice(0, 10)).find((x) => x.key == v.a);
      if ("undo" in d) {
        v.u.forEach(([x, t]) => setPlan(x, t));
        v.u = null;
        v.msg = "Undone";
      } else if ("use" in d) {
        v.u = [[l, plan(l)]];
        setPlan(l, last(l.sub, other(l.bat), l.key).t);
        v.msg = "Plan filled in";
      } else {
        const f = following(l);
        if (!f) {
          v.msg = "No later lecture in the next 60 days";
        } else {
          v.u = [
            [l, plan(l)],
            [f, plan(f)],
          ];
          setPlan(f, [plan(l), plan(f)].filter(Boolean).join("; "));
          setPlan(l, "");
          v.msg = "Moved to " + fmt(f.date) + ", " + f.start;
        }
      }
      draw();
    }
  });
  dlg.addEventListener("input", (e) => {
    const v = st[st.length - 1],
      t = e.target;
    if (t.id == "plan") {
      setPlan(
        day(v.a.slice(0, 10)).find((x) => x.key == v.a),
        t.value,
      );
      dlg.querySelector("[data-mv]").disabled = !t.value.trim();
    }
    if (t.id == "note") Store.put("note", { type: "Note", text: t.value });
    if (t.id == "q") {
      v.q = t.value;
      v.p = 0;
      const c = t.selectionStart;
      draw();
      $("q").focus();
      $("q").setSelectionRange(c, c);
    }
  });
  const addNow = () => {
    const t = $("it").value.trim();
    if (!t) return $("it").focus();
    if (!$("id").value) return $("id").focus();
    if (!$("im").value) return $("im").focus();
    addItem(t, $("id").value, $("im").value);
    const d = $("id").value;
    st.pop();
    if (!st.length) st = [{ n: "day", a: d }];
    draw();
    $("dt").focus();
  };
  dlg.addEventListener("keydown", (e) => {
    if (e.key != "Enter" || e.isComposing || !e.target.matches("#it,#id,#im")) return;
    e.preventDefault();
    addNow();
  });
  /* main screen */
  /* the map: the route is the day, and each lecture is a stop on it */
  let shown = null, // Monday of the week in the dock, null = the week of the next lecture
    pick = null, // day picked in the dock
    peek = null, // hour the arrow is dragged to
    span = [6, 19];
  const SKIES = { auto: null, dawn: 6.3, day: 11, dusk: 18.2, night: 22.5 };
  let look = "dusk"; // the town looks best at sunset; the sky button and the voice can follow the clock
  try {
    look = localStorage.getItem("dash-sky") || look;
  } catch {}
  if (!(look in SKIES)) look = "dusk";
  const hours = (n) => n.getHours() + n.getMinutes() / 60;
  const place = (h) => (h - span[0]) / (span[1] - span[0]);
  const week = () => shown || iso(mon(D((nextUp() || { date: iso(now()) }).date)));
  const moment = () => {
    const n = now();
    if (peek != null) n.setHours(Math.floor(peek), Math.round((peek % 1) * 60), 0, 0);
    return n;
  };
  /** The day on the route: the picked one, today while it still has lectures, or the next teaching day. */
  const onPath = (n) => {
    const t = iso(n);
    if (pick) return pick;
    return peek != null || live(t).some((l) => at(l.date, l.end) > n) ? t : nextFrom(n)?.date || t;
  };
  const stage = () => {
    const n = moment(),
      t = iso(n),
      s = onPath(n),
      q = live(s),
      other = pick && pick != t,
      l = other ? q[0] : nextFrom(n);
    let a, b, c;
    if (other) {
      a = fmt(s, { weekday: "long", day: "numeric", month: "long" });
      b = q.length ? q.length + (q.length == 1 ? " lecture" : " lectures") : off(s) ? "Day off" : "Nothing planned";
      c = q.length ? `${q[0].start} to ${q.at(-1).end}` : "";
    } else if (!l) [a, b, c] = [off(t) ? "Lectures paused" : "All clear", "No lectures ahead", ""];
    else {
      const x = at(l.date, l.start),
        y = at(l.date, l.end),
        nm = l.bat + " " + l.sub,
        d = `${nm}, ${fmt(l.date)} at ${l.start}`;
      if (n >= x) [a, b, c] = ["Mission in progress", nm, `${left(y - n)} left in ${l.room || "class"}`];
      else if (l.date == t)
        [a, b, c] = [live(t)[0] == l ? "First mission" : "Next mission", nm, `Starts in ${left(x - n)}, room ${l.room}`];
      else if (off(t)) [a, b, c] = ["Lectures paused", "Back " + fmt(l.date), `${nm} at ${l.start}, in ${left(x - n)}`];
      else
        [a, b, c] = [
          live(t).length ? "Every job done, boss" : "Laying low today",
          live(t).length ? "Day complete" : "Day off",
          "Next, " + d,
        ];
    }
    if (peek != null)
      a = n.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + ", " + a[0].toLowerCase() + a.slice(1);
    const r = l && last(l.sub, l.bat, l.key),
      p = l && plan(l).trim();
    document.documentElement.style.cssText = l ? tint(l.sub) : "";
    $("stage").classList.toggle("on", !other && !!l && n >= at(l.date, l.start));
    $("stage").innerHTML =
      `<p class="eye">${esc(a)}</p><h1>${esc(b)}</h1>${c ? `<p class="lead">${esc(c)}</p>` : ""}${l ? `<div class="facts"><p><small>Last time</small><span class="two-l">${esc(r ? r.t || "Left blank" : "Nothing logged")}</span></p><p><small>Plan</small><span class="two-l">${esc(p || "Nothing yet")}</span></p></div><button class="btn main" data-go="${l.key}">${p ? "Edit plan" : "Write plan"}<kbd>P</kbd></button>` : ""}`;
    /* the route and its stops. The phone keyboard squeezes the page, so the map waits until it closes. */
    if (keyboard()) return;
    const A = q.length ? num(q[0].start) : 7,
      Z = q.length ? Math.max(...q.map((x) => num(x.end))) : 14;
    span = [A - 1, Z + 1];
    const h = SKIES[look] ?? hours(n),
      mine = L.filter(taught);
    paintCity(h, mine);
    const jobs = items().filter((x) => x.d == s && !x.ok),
      small = innerWidth < 900,
      walls = ["nav", "hud", "stage", "dock", "zoom"]
        .map((i) => $(i).getBoundingClientRect())
        .concat(document.querySelector(".tools").getBoundingClientRect()),
      col = $("quests").getBoundingClientRect(),
      key = [innerWidth, innerHeight, s, q.length, Math.min(3, jobs.length), ...walls.map((r) => Math.round(r.top / 8))].join();
    if (col.width) walls.push({ left: col.left, right: innerWidth, top: 0, bottom: innerHeight });
    if (key != laid) {
      laid = key;
      way = City.plan(
        q.length,
        walls,
        small ? { w: 74, h: 54 } : { w: 118, h: 70 },
        small ? Math.min(1, jobs.length) : Math.min(3, jobs.length),
      );
    }
    if (!way) return;
    const when = hours(n),
      d = !q.length ? 0 : s > t ? 0 : s < t ? way.len : along(when, q),
      cutAt = (a, b) =>
        [spot(a), ...way.line.filter((p) => p[2] > a && p[2] < b), spot(b)]
          .map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1))
          .join(" "),
      end = way.line.at(-1),
      from = way.line[0];
    $("route").innerHTML = q.length
      ? `<defs><linearGradient id="heat" gradientUnits="userSpaceOnUse" x1="0" y1="${innerHeight * 0.7}" x2="${innerWidth * 0.75}" y2="0"><stop stop-color="#d23a26"/><stop offset="1" stop-color="#f0c14f"/></linearGradient></defs><polyline class="edge" points="${cutAt(0, way.len)}"/><polyline class="gone" points="${cutAt(0, d)}"/><polyline class="togo" points="${cutAt(d, way.len)}"/><circle cx="${from[0]}" cy="${from[1]}" r="8"/><g transform="translate(${end[0]} ${end[1]})"><rect x="-13" y="-13" width="26" height="26" rx="4"/><path d="M-9-9h6v6h-6zM3-9h6v6H3zM-3-3h6v6h-6zM-9 3h6v6h-6zM3 3h6v6H3z"/></g>`
      : "";
    const me = spot(d),
      a1 = spot(Math.max(0, d - 6)),
      a2 = spot(Math.min(way.len, d + 6)),
      you = $("you");
    $("pins").innerHTML =
      q
        .map((x, i) => {
          const [c, w] = state(x),
            p = c == "now" && peek == null && !other ? { x: me[0], y: me[1] } : way.stops[i]; // the running one rides with the arrow
          if (!p) return "";
          return `<button class="pin ${c}" style="${tint(x.sub)};left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px" data-go="${x.key}" aria-label="${esc(`${x.start}, ${x.bat} ${x.sub}, room ${x.room}, ${w}`)}"><b>${c == "past" ? CK : ""}${esc(x.sub)}</b><span>${x.start}<i> ${esc(x.bat)}</i></span></button>`;
        })
        .join("") +
      jobs
        .slice(0, way.side.length)
        .map(
          (x, i) =>
            `<button class="pin job" style="left:${way.side[i].x.toFixed(1)}px;top:${way.side[i].y.toFixed(1)}px" data-open="day" data-a="${s}" aria-label="${esc(x.h + ", " + x.t)}"><b>!</b><span>${x.h}<i> ${esc(x.t)}</i></span></button>`,
        )
        .join("");
    you.style.cssText = `left:${me[0]}px;top:${me[1]}px;--r:${Math.atan2(a2[1] - a1[1], a2[0] - a1[0]) + Math.PI / 2}rad`;
    you.setAttribute("aria-valuemin", span[0].toFixed(1));
    you.setAttribute("aria-valuemax", span[1].toFixed(1));
    you.setAttribute("aria-valuenow", Math.max(span[0], Math.min(span[1], when)).toFixed(1));
    you.setAttribute("aria-valuetext", n.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
  };
  /* the artwork is the backdrop of the sign-in, the opening and the mission card */
  const poster = document.createElement("canvas");
  City.art(poster, 1200, 760);
  const ART = document.createElement("style");
  ART.textContent = `:root{--art:url(${poster.toDataURL("image/jpeg", 0.85)})}`;
  document.head.append(ART);
  City.art(
    $("sky"),
    Math.min(1920, innerWidth * Math.min(2, devicePixelRatio || 1)),
    Math.min(1920, innerHeight * Math.min(2, devicePixelRatio || 1)),
  );
  /** The opening, once each time the page is opened: like a game loading in. Any tap or key skips it. */
  let opened = false;
  const opening = () => {
    if (opened) return;
    opened = true;
    if (!Store.status().data) return; // the sign-in card is on the artwork instead
    const n = now(),
      l = nextFrom(n);
    $("gate").hidden = true;
    $("open").innerHTML =
      `<p>${n.getHours() < 12 ? "Good morning, boss" : n.getHours() < 17 ? "Good afternoon, boss" : "Good evening, boss"}</p><b>${l ? esc(name(l)) : "No missions"}</b><span>${l ? (n >= at(l.date, l.start) ? `On now in ${esc(l.room || "class")}` : `Next mission in ${left(at(l.date, l.start) - n)}`) : "The city is yours"}</span><i class="load-bar"><i></i></i>`;
    $("splash").className = "load";
    const go = (e) => {
      if (e?.type == "keydown") e.stopImmediatePropagation(); // it only skips, it isn't a shortcut yet
      clearTimeout(t);
      removeEventListener("pointerdown", go, true);
      removeEventListener("keydown", go, true);
      $("splash").className = "gone";
      city.classList.add("land");
    };
    const t = setTimeout(go, 2600);
    addEventListener("pointerdown", go, true);
    addEventListener("keydown", go, true);
  };
  let tall = [0, 0]; // the page's width and its full height, without the keyboard
  const keyboard = () => {
    if (tall[0] != innerWidth || innerHeight > tall[1]) tall = [innerWidth, innerHeight];
    return (
      matchMedia("(pointer:coarse)").matches &&
      !!document.activeElement?.matches("input,textarea") &&
      innerHeight < tall[1] * 0.85
    );
  };
  let laid = "", // what the route was worked out for
    way = null;
  const paintCity = (h, mine = []) =>
    City.set(
      h < 5.5 || h >= 19.5 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : "dusk",
      mine.map((x) => HUES[norm(x.sub)] ?? 160),
    );
  /** The point this far along the route. */
  const spot = (d) => {
    const l = way.line,
      i = l.findIndex((p) => p[2] >= d);
    if (i <= 0) return i ? l.at(-1) : l[0];
    const [a, b] = [l[i - 1], l[i]],
      k = (d - a[2]) / (b[2] - a[2] || 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  /** How far along the route an hour is. A lecture takes the last and first few steps around its stop. */
  const along = (h, q) => {
    const w = 18,
      K = [[span[0], 0]];
    q.forEach((l, i) => K.push([num(l.start), way.at[i + 1] - w], [num(l.end), way.at[i + 1] + w]));
    K.push([span[1], way.len]);
    if (h <= K[0][0]) return 0;
    for (let i = 1; i < K.length; i++)
      if (h <= K[i][0])
        return Math.max(0, K[i - 1][1] + ((K[i][1] - K[i - 1][1]) * (h - K[i - 1][0])) / (K[i][0] - K[i - 1][0] || 1));
    return way.len;
  };
  const state = (l) => {
    const n = now();
    if (paused(l)) return ["off", "Paused"];
    if (at(l.date, l.end) <= n) return ["past", "Done"];
    if (at(l.date, l.start) <= n) return ["now", "Now"];
    return has(l) ? ["", plan(l).trim()] : ["", "No plan"];
  };
  const taught = (r) => !/^skip(ped)?$/i.test(r.t);
  const days = () => {
    const t = iso(now()),
      ds = wk(D(week())),
      s = onPath(now());
    $("week").innerHTML = `<button class="btn sq" data-w="-7" aria-label="Previous week">${LT}</button>${ds
      .map(
        (d) =>
          `<button class="dy ${d == t ? "td" : ""}" data-d="${d}" aria-pressed="${d == s}" aria-label="${fmt(d)}, ${live(d).length} lectures"><small>${fmt(d, { weekday: "short" })}</small><b>${D(d).getDate()}</b><span>${live(
            d,
          )
            .map((l) => `<i style="${tint(l.sub)}" class="${has(l) ? "p" : ""}"></i>`)
            .join("")}</span></button>`,
      )
      .join(
        "",
      )}<button class="btn sq" data-w="7" aria-label="Next week">${RT}</button><button class="btn" id="tw" data-w="0" ${shown || pick ? "" : "hidden"}>Now</button>`;
  };
  /* dragging the arrow along the route looks ahead in the day; letting go brings it back */
  let homeward = 0;
  const slide = (h) => {
    clearTimeout(homeward);
    cancelAnimationFrame(homeward);
    pick = null;
    peek = Math.max(span[0] + 0.05, Math.min(span[1] - 0.05, h));
    stage();
  };
  const letGo = (ms) => {
    clearTimeout(homeward);
    homeward = setTimeout(() => {
      const from = peek,
        to = Math.max(span[0], Math.min(span[1], hours(now()))),
        t0 = performance.now();
      const step = (t) => {
        const k = calm.matches ? 1 : Math.min(1, (t - t0) / 500);
        peek = k < 1 ? from + (to - from) * (1 - Math.pow(1 - k, 3)) : null;
        stage();
        if (k < 1) homeward = requestAnimationFrame(step);
        else days();
      };
      if (from != null) homeward = requestAnimationFrame(step);
    }, ms);
  };
  $("you").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    $("you").setPointerCapture(e.pointerId);
    $("you").classList.add("held");
  });
  $("you").addEventListener("pointermove", (e) => {
    if (!$("you").hasPointerCapture(e.pointerId)) return;
    const q = live(iso(now()));
    if (!q.length || !way) return;
    if (pick || onPath(now()) != iso(now())) slide(hours(now())); // the arrow drives today's route
    let best = [1e9, 0];
    for (let i = 0; i <= 240; i++) {
      const h = span[0] + ((span[1] - span[0]) * i) / 240,
        p = spot(along(h, q)),
        d = Math.hypot(p[0] * zoom + pan[0] - e.clientX, p[1] * zoom + pan[1] - e.clientY);
      if (d < best[0]) best = [d, h];
    }
    slide(best[1]);
  });
  for (const v of ["pointerup", "pointercancel"])
    $("you").addEventListener(v, () => {
      $("you").classList.remove("held");
      letGo(1400);
    });
  $("you").addEventListener("keydown", (e) => {
    const k = { ArrowLeft: -0.25, ArrowDown: -0.25, ArrowRight: 0.25, ArrowUp: 0.25 }[e.key];
    if (!k) return;
    e.preventDefault();
    slide((peek ?? Math.max(span[0], Math.min(span[1], hours(now())))) + k);
    letGo(4000);
  });
  /* the map can be dragged to look around; it comes back by itself */
  let pan = [0, 0],
    zoom = 1,
    grip = null,
    homing = 0;
  const fingers = new Map();
  const shift = (x, y, soft) => {
    const m = City.margin - 10,
      f = (v, w) => Math.max(w - zoom * (w + m), Math.min(zoom * m, v));
    pan = [f(x, innerWidth), f(y, innerHeight)]; // where the page's top left corner sits; never past the edge of the city
    document.querySelectorAll(".pan").forEach((e) => {
      e.classList.toggle("soft", !!soft);
      e.style.setProperty("--z", zoom); // the labels use it to keep their size
      e.style.transform = `translate(${pan[0]}px,${pan[1]}px) scale(${zoom})`;
    });
  };
  const city = $("city");
  /** Zooms around a point on the screen: that spot of the city stays where it is. */
  const zoomTo = (z, x, y, soft) => {
    const least = Math.max(...[innerWidth, innerHeight].map((v) => v / (v + 2 * City.margin - 20)));
    z = Math.max(least, Math.min(3, z));
    if (Math.abs(z - 1) < 0.03) z = 1;
    if (x == null) {
      const r = $("you").getBoundingClientRect(); // the buttons and the voice zoom in on the arrow
      [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) [x, y] = [innerWidth / 2, innerHeight / 2];
    }
    const k = z / zoom;
    zoom = z;
    $("tip").hidden = true;
    clearTimeout(homing);
    shift(x - (x - pan[0]) * k, y - (y - pan[1]) * k, soft);
    if (z == 1) homing = setTimeout(() => shift(0, 0, true), 1200);
    $("z0").hidden = z == 1;
    $("z0").textContent = Math.round(z * 100) + "%";
    $("zi").disabled = z >= 3;
    $("zo").disabled = z <= least + 0.001;
  };
  const zoomHome = () => {
    zoomTo(1, null, null, true);
    clearTimeout(homing);
    shift(0, 0, true);
  };
  $("zi").onclick = () => zoomTo(zoom * 1.35, null, null, true);
  $("zo").onclick = () => zoomTo(zoom / 1.35, null, null, true);
  $("z0").onclick = zoomHome;
  const onMap = (e) => e.target.closest?.("#city,#marks");
  document.addEventListener(
    "wheel",
    (e) => {
      if (!onMap(e)) return e.ctrlKey && $("app").contains(e.target) && !dlg.open ? e.preventDefault() : undefined;
      e.preventDefault();
      const d = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 33 : 1)));
      zoomTo(zoom * Math.exp(-d * (e.ctrlKey ? 0.008 : 0.0018)), e.clientX, e.clientY);
    },
    { passive: false },
  );
  /* two fingers: zoom and move together, also when a finger lands on a pin */
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType != "touch" || !onMap(e) || e.target.closest("#you")) return;
      if (e.isPrimary) fingers.clear();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) grip = null;
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (e) => {
      if (!fingers.has(e.pointerId)) return;
      const two = () => {
        const [a, b] = [...fingers.values()];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) || 1];
      };
      const o = fingers.size == 2 && two();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (!o) return;
      const t = two();
      pan = [pan[0] + t[0] - o[0], pan[1] + t[1] - o[1]];
      zoomTo((zoom * t[2]) / o[2], t[0], t[1]);
    },
    true,
  );
  for (const v of ["pointerup", "pointercancel"]) document.addEventListener(v, (e) => fingers.delete(e.pointerId), true);
  city.addEventListener("pointerdown", (e) => {
    if (fingers.size > 1) return;
    clearTimeout(homing);
    grip = [e.clientX - pan[0], e.clientY - pan[1]];
    city.setPointerCapture(e.pointerId);
    tip(e);
  });
  city.addEventListener("pointermove", (e) => {
    if (!grip) return fingers.size ? undefined : tip(e);
    const x = e.clientX - grip[0],
      y = e.clientY - grip[1];
    if (Math.hypot(x - pan[0], y - pan[1]) > 3) {
      $("tip").hidden = true;
      shift(x, y);
    }
  });
  for (const v of ["pointerup", "pointercancel"])
    city.addEventListener(v, () => {
      grip = null;
      if (zoom == 1) homing = setTimeout(() => shift(0, 0, true), 5000); // zoomed in, it stays where you put it
    });
  /* each coloured building is a lecture you taught; point at one to see what you covered */
  const tip = (e) => {
    const m = L.filter(taught),
      o = City.hit((e.clientX - pan[0]) / zoom, (e.clientY - pan[1]) / zoom, m.length),
      r = o && m[o.n];
    $("tip").hidden = !r;
    city.style.cursor = r ? "pointer" : "";
    if (!r) return;
    $("tip").innerHTML =
      `<b>${esc(r.bat)} ${esc(r.sub)}</b><small>${fmt(r.d)}</small><span class="two-l">${esc(r.t || "Left blank")}</span>`;
    $("tip").style.cssText =
      `left:${Math.max(125, Math.min(innerWidth - 125, o.x * zoom + pan[0]))}px;top:${Math.max(90, o.y * zoom + pan[1])}px`;
  };
  city.addEventListener("pointerleave", () => ($("tip").hidden = true));
  /* your turf: one building for each lecture taught, coloured by subject */
  const turf = () => {
    const m = {};
    L.filter(taught).forEach((r) => (m[norm(r.sub)] ??= { sub: r.sub, n: 0 }).n++);
    return Object.values(m).sort((a, b) => b.n - a.n);
  };
  let held = null;
  const badge = () => {
    const m = turf(),
      n = m.reduce((s, x) => s + x.n, 0);
    $("ln").textContent = n;
    $("xt").textContent = n == 1 ? "building" : "buildings";
    $("xb").innerHTML = m.map((x) => `<i style="${tint(x.sub)};flex:${x.n}"></i>`).join("");
    $("lvl").setAttribute("aria-label", `Your turf, ${n} buildings`);
    if (held != null && n > held && mode == "idle") {
      say(`${name(L.filter(taught).at(-1))} is logged. That building is yours now, boss.`);
      beep([523, 784]);
    }
    held = n;
  };
  /* the end of a lecture: once for each one, and a bigger show after the last one of the day */
  let cheered = "",
    calmDown = null;
  try {
    cheered = localStorage.getItem("dash-cheered") || "";
  } catch {}
  const party = (l, final, n = now()) => {
    const t = iso(n),
      q = live(l.date),
      up = nextFrom(n),
      due = items().filter((x) => x.d == t),
      box = (k, a, of) => `<div><b data-n="${a}">0</b><small>of ${of} ${k}</small></div>`,
      el = $("party");
    const next = up
      ? `${name(up)}, ${up.date == t ? "in " + left(at(up.date, up.start) - n) : fmt(up.date) + " at " + up.start}`
      : "";
    el.className = final ? "final" : "";
    el.innerHTML =
      (final ? `<canvas></canvas>` : "") +
      `<div class="show"><p class="${final ? "" : "who"}">${final ? "The city is yours, boss" : esc(name(l))}</p><b class="slam">${final ? "Day complete" : "Mission completed"}</b>` +
      (final
        ? `<div class="tally">${box(q.length == 1 ? "lecture" : "lectures", q.length, q.length)}${due.length ? box(due.length == 1 ? "reminder" : "reminders", due.filter((x) => x.ok).length, due.length) : box("planned", q.filter(has).length, q.length)}${box("glasses", Math.min(8, glasses(t)), 8)}</div>`
        : `<ul><li><span>Time in class</span><strong>${left(at(l.date, l.end) - at(l.date, l.start)).replace(/ 0 min$/, "")}</strong></li><li><span>Done today</span><strong>${q.filter((x) => at(x.date, x.end) <= n).length} of ${q.length}</strong></li><li><span>When you log it</span><strong class="y">+1 building</strong></li></ul>`) +
      `${next ? `<small class="nx">Next mission: ${esc(next)}</small>` : ""}</div>`;
    el.hidden = false;
    $("city").classList.toggle("dim", !final);
    const stop = final ? City.fireworks(el.querySelector("canvas")) : null,
      t0 = performance.now();
    const count = () => {
      if (el.hidden) return;
      const k = calm.matches ? 1 : Math.max(0, Math.min(1, (performance.now() - t0 - 900) / 900));
      el.querySelectorAll("[data-n]").forEach((b) => (b.textContent = Math.round(b.dataset.n * k)));
      if (k < 1) requestAnimationFrame(count);
    };
    if (final) count();
    beep(final ? [392, 523, 659, 784, 659, 784, 1047, 1319] : [523, 659, 784, 1047]);
    clearTimeout(calmDown?.t);
    const end = (e) => {
      if (e?.type == "keydown") e.stopImmediatePropagation();
      clearTimeout(calmDown.t);
      removeEventListener("keydown", end, true);
      el.onclick = null;
      stop?.();
      el.hidden = true;
      $("city").classList.remove("dim");
    };
    calmDown = { t: setTimeout(end, final ? 11000 : 5500) };
    addEventListener("keydown", end, true);
    el.onclick = end;
  };
  /** Waits while you're typing, talking or on another tab, and forgets a lecture that ended long ago. */
  const cheer = () => {
    if ($("app").hidden || !$("party").hidden || dlg.open || document.hidden || mode == "hear" || $("splash").className == "load")
      return;
    if (document.activeElement == $("cmd") && $("cmd").value) return;
    const n = now(),
      q = live(iso(n)).sort((a, b) => (a.end < b.end ? -1 : 1)),
      l = q.filter((x) => at(x.date, x.end) <= n).pop();
    if (!l || l.key <= cheered) return;
    cheered = l.key;
    try {
      localStorage.setItem("dash-cheered", cheered);
    } catch {}
    const final = l == q.at(-1);
    if (n - at(l.date, l.end) < (final ? 180 : 30) * 6e4) party(l, final);
  };
  /* short game sounds, off until switched on in the level popup */
  let snd = false,
    ac = null;
  try {
    snd = localStorage.getItem("dash-sound") == "on";
  } catch {}
  const beep = (f) => {
    if (!snd) return;
    try {
      ac ??= new AudioContext();
      f.forEach((hz, i) => {
        const o = ac.createOscillator(),
          v = ac.createGain(),
          t = ac.currentTime + i * 0.09;
        o.type = "triangle";
        o.frequency.value = hz;
        v.gain.setValueAtTime(0.0001, t);
        v.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
        v.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(v).connect(ac.destination);
        o.start(t);
        o.stop(t + 0.24);
      });
    } catch {}
  };
  /* today's jobs: the plans still to write, the reminders and the water */
  const goals = () => {
    const n = now(),
      t = iso(n),
      s = onPath(n),
      w = glasses(t);
    return [
      ...live(s)
        .filter((l) => at(l.date, l.end) > n)
        .map((l) => ({
          ok: !!has(l),
          h: l.start,
          html: `Plan ${esc(l.bat)} ${esc(l.sub)}`,
          sub: s == t ? l.start : fmt(s),
          a: `data-go="${l.key}"`,
        })),
      ...items()
        .filter((x) => (x.ok ? x.d == t : x.d <= t))
        .sort((a, b) => (a.d + a.h < b.d + b.h ? -1 : 1))
        .map((x) => ({
          ok: x.ok,
          html: esc(x.t),
          sub: x.d < t ? "Since " + fmt(x.d) : x.h,
          late: !x.ok && at(x.d, x.h) < n,
          a: `data-ck="${+x.i}" aria-pressed="${x.ok}"`,
        })),
      { ok: w >= 8, html: "Drink 8 glasses", sub: `${w} of 8`, a: "data-sip" },
    ];
  };
  const goal = (x) =>
    `<button class="q ${x.ok ? "ok" : ""}" ${x.a}><span class="box">${CK}</span><span class="x"><span>${x.html}</span><small class="${x.late ? "warn" : ""}">${x.sub}</small></span></button>`;
  const quests = () => {
    const q = goals(),
      done = q.filter((x) => x.ok).length,
      k = Math.max(
        1,
        Math.min(6, Math.floor(($("dock").getBoundingClientRect().top - $("quests").getBoundingClientRect().top - 110) / 48)),
      ),
      s = [...q].sort((a, b) => a.ok - b.ok);
    $("quests").innerHTML = `<div class="sp"><h2>Side jobs</h2><span>${done}/${q.length}</span></div>${s
      .slice(0, s.length > k ? k - 1 : k)
      .map(goal)
      .join(
        "",
      )}<div class="qf">${s.length > k ? `<button data-open="quests">Show all ${s.length}</button>` : ""}<button data-open="add">Add a reminder</button></div>`;
    $("qn").textContent = `${done}/${q.length}`;
  };
  const water = () => {
    const n = glasses(iso(now()));
    $("wn").textContent = n + (innerWidth < 900 ? "/8" : " of 8");
    $("wb").innerHTML = Array.from({ length: 8 }, (_, i) => `<b class="${i < n ? "on" : ""}"></b>`).join("");
    $("wm").disabled = !n;
    return n;
  };
  const drink = (k) => {
    const s = iso(now());
    Store.put("water|" + s, { type: "Water", date: s, text: String(Math.max(0, glasses(s) + k)) });
    return water();
  };
  let fl = 25,
    fr = 1500,
    fe = 0;
  const focus = () => {
    const l = fe ? Math.max(0, Math.ceil((fe - Date.now()) / 1000)) : fr;
    if (fe && !l) {
      fe = 0;
      fr = 0;
    }
    $("ft").textContent = l || fe ? String(Math.floor(l / 60)).padStart(2, 0) + ":" + String(l % 60).padStart(2, 0) : "Done";
    $("fb").style.transform = `scaleX(${1 - l / (fl * 60)})`;
    if ($("fs").dataset.s != !!fe + "") {
      $("fs").dataset.s = !!fe;
      $("fs").innerHTML = fe ? PA : PL;
      $("fs").setAttribute("aria-label", fe ? "Pause focus" : "Start focus");
    }
    $("fl").textContent = fl + " min";
  };
  const tog = () => {
    if (fe) {
      fr = Math.ceil((fe - Date.now()) / 1000);
      fe = 0;
    } else {
      if (!fr) fr = fl * 60;
      fe = Date.now() + fr * 1000;
    }
    focus();
  };
  const tick = () => {
    const n = now(),
      k = iso(n) + n.getHours() + ":" + n.getMinutes(),
      hm = n.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    $("clock").textContent = hm;
    if (k == seen) return;
    const first = !seen;
    seen = k;
    home();
    const x = !first && items().find((x) => !x.ok && x.d == iso(n) && x.h == hm);
    if (x && mode == "idle") say("Due now: " + x.t, 60000);
  };
  const home = () => {
    if (!Store.status().data) return;
    const n = now(),
      t = iso(n);
    $("date").textContent = n.toLocaleDateString(
      "en-GB",
      innerWidth < 1200
        ? { weekday: "short", day: "numeric", month: "short" }
        : { weekday: "long", day: "numeric", month: "short" },
    );
    stage();
    days();
    quests();
    badge();
    water();
  };
  /* commands, spoken or typed. run() does what was asked and returns the answer. */
  let undo = null; // takes back the last command, if it changed something
  const time = (s) => {
    const m = s.match(/\b(?:at|by) (\d{1,2})(?:[:.](\d\d))?(?: o'?clock)? ?(am|pm)?\b/i);
    if (!m) return;
    let h = +m[1];
    const ap = (m[3] || "").toLowerCase();
    if ((ap == "pm" && h < 12) || (!ap && h < 7)) h += 12;
    if (ap == "am" && h == 12) h = 0;
    return h < 24 && (m[2] || 0) < 60 ? [String(h).padStart(2, 0) + ":" + (m[2] || "00"), m[0]] : undefined;
  };
  const remind = (x) => {
    const h = time(x),
      tomorrow = /\btomorrow\b/i.test(x);
    let d = now();
    if (h) x = x.replace(h[1], "");
    if (tomorrow || (!/\btoday\b/i.test(x) && at(iso(d), h ? h[0] : "17:00") <= d)) d = add(d, 1); // or that time has passed
    x = x
      .replace(/\b(today|tomorrow)\b/gi, "")
      .replace(/\s+/g, " ")
      .replace(/[\s.,]+$/, "")
      .trim();
    if (!x) return "Remind you to do what?";
    const t = x[0].toUpperCase() + x.slice(1, 80),
      i = addItem(t, iso(d), h ? h[0] : "17:00");
    undo = () => markItem(i, "Deleted");
    return `Reminder set for ${fmt(iso(d))} at ${h ? h[0] : "17:00"}: ${t}`;
  };
  const name = (l) => l.bat + " " + l.sub;
  /** The class named in a sentence, however it was heard ("F Y I T B 2 oop"). */
  const heard = (q) => {
    const n = norm(q);
    return W.flat()
      .map(([, , sub, bat]) => ({ sub, bat }))
      .filter((c) => n.includes(norm(c.bat)) && n.includes(norm(c.sub)))
      .sort((a, b) => b.bat.length - a.bat.length)[0];
  };
  const show = (v, t) => {
    setTimeout(() => top_(v), 600);
    return t;
  };
  const run = (t) => {
    undo = null;
    t = t
      .replace(/\b([ap])\.? ?m\b\.?/gi, "$1m")
      .replace(/[?!.]+$/, "")
      .trim();
    const q = t.toLowerCase();
    let m;
    if ((m = t.match(/\bremind me (?:to |about )?(.+)/i))) return remind(m[1]);
    if ((m = t.match(/\bplan (?:for )?(?:the |my )?next (?:lecture|class|one)?\s*(?:is |to |as |: ?)?(.+)/i))) {
      const l = nextUp();
      if (!l) return "No lectures coming up";
      const old = plan(l);
      setPlan(l, m[1][0].toUpperCase() + m[1].slice(1));
      undo = () => setPlan(l, old);
      return `Plan for ${name(l)}, ${fmt(l.date)}: ${plan(l)}`;
    }
    if (/\b(cover|covered|taught|teach|last time)\b/.test(q)) {
      const c = heard(q) || nextUp(),
        r = c && last(c.sub, c.bat);
      if (!c) return "Say the class too, like FYIT B2 OOP";
      return r ? `${name(c)}, ${fmt(r.d)}: ${r.t || "left blank"}` : `Nothing logged for ${name(c)}`;
    }
    if (/\b(water|glass|drank|drink)\b/.test(q)) {
      const k = /\b(remove|undo|less|minus)\b/.test(q) ? -1 : 1,
        old = glasses(iso(now())),
        n = drink(k);
      if (n != old) undo = () => drink(-k);
      return `${n} of 8 glasses today`;
    }
    if (/\b(focus|timer)\b/.test(q)) {
      const stop = /\b(stop|pause)\b/.test(q);
      if (stop == !!fe) tog();
      return stop ? "Focus paused" : `Focus started, ${fl} minutes`;
    }
    if (/\b(music|song|spotify|youtube)\b/.test(q)) return "Music isn't connected yet";
    if (/\btomorrow\b/.test(q) && !time(t)) {
      const s = iso(add(now(), 1)),
        l = live(s);
      if (l.length) return `${l.length} tomorrow: ` + l.map((x) => `${x.start} ${name(x)}`).join(", ");
      return off(s) ? "Lectures are paused tomorrow" : "No lectures tomorrow";
    }
    if (/\b(next|now)\b/.test(q)) {
      const n = now(),
        l = nextUp();
      if (!l) return "No lectures coming up";
      return at(l.date, l.start) <= n
        ? `${name(l)} now, room ${l.room}, ${left(at(l.date, l.end) - n)} left`
        : `${name(l)}, ${fmt(l.date)} at ${l.start}, room ${l.room}`;
    }
    if ((m = q.match(/\b(dawn|morning|day|sunset|dusk|evening|night|dark|light|auto|real)\b.*\b(sky|mode|look)\b/))) {
      const k = { morning: "dawn", sunset: "dusk", evening: "dusk", dark: "night", light: "day", real: "auto" }[m[1]] || m[1];
      paintAs(k);
      return k == "auto" ? "The sky follows the clock" : `Sky set to ${k}`;
    }
    if ((m = q.match(/\bzoom(?:ed|ing)?\b ?(in|out)?/))) {
      if (m[1]) zoomTo(m[1] == "in" ? zoom * 1.6 : zoom / 1.6, null, null, true);
      else zoomHome();
      return m[1] ? `Zoomed ${m[1]}` : "Back to the normal view";
    }
    if (/\b(calendar|month)\b/.test(q)) return show("cal", "Opening your calendar");
    if (/\breminders?\b/.test(q)) return show("rem", "Opening reminders");
    if (/\bnotes?\b/.test(q) && !time(t)) return show("note", "Opening your note");
    if (/\b(class|classes|batch|batches)\b/.test(q)) return show("classes", "Opening classes");
    if (time(t) || /\btomorrow\b/.test(q)) return remind(t);
    if (/\btoday\b|\bmy day\b/.test(q)) return show("day", "Opening today");
    return `I didn't understand "${t.length > 40 ? t.slice(0, 40) + "…" : t}"`;
  };

  /* the voice bar */
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition,
    HINTS = [
      "What's next?",
      "Remind me to print notes tomorrow at 9 am",
      "Plan for next lecture is 4C and 4D",
      "What did I cover last time?",
    ];
  let mode = "idle", // idle | hear | say
    rec = null,
    tm = 0,
    hint = 0,
    level = 0; // how lively the waveform is, 0 to 1
  const idle = () => {
    clearTimeout(tm);
    mode = "idle";
    undo = null;
    $("un").hidden = true;
    $("mic").setAttribute("aria-pressed", false);
    $("mic").setAttribute("aria-label", "Speak a command");
    $("vt").className = "s";
    $("vt").textContent = `Try "${HINTS[hint++ % HINTS.length]}"`;
  };
  const say = (t, ms = 9000) => {
    clearTimeout(tm);
    mode = "say";
    level = 0.6;
    $("mic").setAttribute("aria-pressed", false);
    $("mic").setAttribute("aria-label", "Speak a command");
    $("vt").className = "";
    $("vt").textContent = t;
    $("un").hidden = !undo;
    tm = setTimeout(idle, ms);
    wave();
  };
  const command = (t) => {
    if (!t.trim()) return;
    const r = run(t);
    home();
    say(r);
  };
  let noVoice = ""; // why voice can't work here, once we know
  const typeInstead = (t) => {
    undo = null;
    noVoice = t;
    $("voice").classList.add("typed");
    say(t, 15000);
    $("cmd").focus(); // a phone keyboard has its own microphone, and Windows has one on Win + H
  };
  const stopHearing = () => {
    const r = rec;
    rec = null;
    r?.abort();
  };
  const hear = () => {
    const own = matchMedia("(pointer:coarse)").matches
      ? "Use your keyboard's mic."
      : "Press Win + H and talk, or type. Then press Enter.";
    if (noVoice) return typeInstead(noVoice);
    if (!Speech) return typeInstead("This browser can't hear commands. " + own);
    if (navigator.brave) return typeInstead("Brave blocks voice. " + own);
    undo = null;
    $("un").hidden = true;
    mode = "hear";
    level = 0.25;
    $("mic").setAttribute("aria-pressed", true);
    $("mic").setAttribute("aria-label", "Stop listening");
    $("vt").className = "";
    $("vt").textContent = "Talk to me, boss";
    const r = (rec = new Speech());
    r.lang = "en-IN";
    r.interimResults = true;
    const quiet = () => {
      if (rec != r) return;
      stopHearing();
      undo = null;
      say("I didn't hear anything. Tap the microphone and try again.");
    };
    clearTimeout(tm);
    tm = setTimeout(quiet, 25000); // long enough to answer the browser's question about the microphone
    r.onstart = () => {
      if (rec != r) return;
      clearTimeout(tm);
      tm = setTimeout(quiet, 12000);
    };
    r.onspeechstart = () => (level = 0.8);
    r.onresult = (e) => {
      if (rec != r) return;
      level = 1;
      const x = e.results[e.results.length - 1],
        t = Array.from(e.results, (y) => y[0].transcript).join("");
      $("vt").textContent = t;
      if (!x.isFinal) return;
      rec = null;
      command(t);
    };
    r.onerror = (e) => {
      if (rec != r) return;
      if (e.error == "no-speech") return quiet();
      rec = null;
      undo = null;
      if (e.error == "not-allowed") say("The microphone is blocked. Allow it from the icon beside the page's address.", 15000);
      else if (e.error == "audio-capture") say("No microphone found.");
      else if (navigator.brave) typeInstead("Brave blocks voice. " + own);
      else if (e.error == "network") say("Voice needs the internet, and it couldn't be reached.");
      else typeInstead("Voice isn't available here. " + own);
    };
    r.onend = quiet;
    try {
      r.start();
    } catch {
      quiet();
    }
    wave();
  };
  $("mic").onclick = () => {
    if (mode != "hear") return hear();
    stopHearing();
    idle();
  };
  $("un").onclick = () => {
    const u = undo;
    undo = null;
    u?.();
    home();
    say("Undone", 3000);
  };
  /* no form here: some viewers block forms, and then nothing would happen */
  const send = () => {
    if (mode == "hear") stopHearing();
    const t = $("cmd").value;
    $("cmd").value = "";
    if (matchMedia("(pointer:coarse)").matches) $("cmd").blur(); // puts the keyboard away so the answer shows
    command(t);
  };
  $("cmd").addEventListener("keydown", (e) => {
    if (e.key != "Enter" || e.isComposing) return;
    e.preventDefault();
    send();
  });
  $("go").onclick = send;
  /* touching anything else while it listens stops it */
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (mode != "hear" || $("voice").contains(e.target)) return;
      stopHearing();
      idle();
    },
    true,
  );
  /* The waveform shows the state: flat when idle, moving while it listens. It isn't the sound itself. */
  const cv = $("wave"),
    g = cv.getContext("2d"),
    calm = matchMedia("(prefers-reduced-motion:reduce)");
  let amp = 0,
    frame = 0;
  const wave = (ms = 0) => {
    cancelAnimationFrame(frame);
    const w = cv.clientWidth,
      h = cv.clientHeight,
      d = Math.min(2, devicePixelRatio || 1);
    if (!w) return;
    if (cv.width != Math.round(w * d)) {
      cv.width = Math.round(w * d);
      cv.height = Math.round(h * d);
    }
    if (mode != "hear") level *= 0.96;
    else level = Math.max(0.25, level * 0.985);
    amp += (level - amp) * 0.12;
    const s = ms / 1000,
      n = Math.floor(w / 4);
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = getComputedStyle(cv).color;
    for (let i = 0; i < n; i++) {
      const edge = Math.sin(((i + 0.5) / n) * Math.PI),
        v = Math.abs(Math.sin(i * 0.55 + s * 6) * 0.6 + Math.sin(i * 0.23 - s * 4.1) * 0.4),
        y = Math.max(2, h * edge * v * amp);
      g.globalAlpha = 0.35 + 0.65 * Math.min(1, amp * edge * 1.6);
      g.fillRect(i * 4, (h - y) / 2, 2, y);
    }
    if (!calm.matches && !document.hidden && (mode == "hear" || amp > 0.01)) frame = requestAnimationFrame(wave);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode == "hear") {
      stopHearing();
      idle();
    } else wave();
  });
  let fit = 0;
  const refit = () => {
    clearTimeout(fit);
    fit = setTimeout(() => {
      home();
      wave();
      if (dlg.open && !dlg.contains(document.activeElement?.closest("input,textarea"))) draw();
    }, 150);
  };
  addEventListener("resize", refit);
  addEventListener("focusout", refit); // the phone keyboard closes with it
  /* controls */
  const LIGHT = I(
      '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>',
    ),
    DARK = I('<path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/>');
  const SKY = {
    auto: ["the clock", '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'],
    dawn: ["dawn", '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v5M9 6.500l3-3 3 3"/>'],
    day: [
      "day",
      '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>',
    ],
    dusk: ["dusk", '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v5M9 5.500l3 3 3-3"/>'],
    night: ["night", '<path d="M19 14.500A7.500 7.500 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>'],
  };
  const paintAs = (t, first) => {
    look = t;
    $("th").innerHTML = I(SKY[t][1]);
    $("th").setAttribute("aria-label", `Sky: ${SKY[t][0]}. Change it`);
    $("th").title = `Sky: ${SKY[t][0]}`;
    if (first) return paintCity(SKIES[t] ?? hours(now()));
    home();
    try {
      localStorage.setItem("dash-sky", look);
    } catch {}
  };
  document.documentElement.dataset.theme = "dark";
  paintAs(look, true);
  $("th").onclick = () => {
    const k = Object.keys(SKY);
    paintAs(k[(k.indexOf(look) + 1) % k.length]);
    say(look == "auto" ? "The sky follows the clock" : `Sky set to ${look}`, 2500);
  };
  $("wp").onclick = () => drink(1);
  $("wm").onclick = () => drink(-1);
  $("fl").onclick = () => {
    fl = fl == 25 ? 50 : fl == 50 ? 10 : 25;
    fr = fl * 60;
    fe = 0;
    focus();
  };
  $("fs").onclick = tog;
  $("nav").innerHTML = [
    ["cal", "Calendar", '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
    ["quests", "Jobs", '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4"/>'],
    [
      "classes",
      "Classes",
      '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-4 2-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>',
    ],
    ["log", "Covered", '<path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3"/>'],
    ["note", "Note", '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5"/>'],
  ]
    .map(([v, t, p]) => `<button data-open="${v}">${I(p)}<span>${t}</span>${v == "quests" ? `<em id="qn"></em>` : ""}</button>`)
    .join("");
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || dlg.open || $("app").hidden || e.target.matches("input,textarea"))
      return;
    const k = {
      "/": () => $("say").offsetParent && $("cmd").focus(),
      v: () => $("mic").click(),
      p: () => $("stage").querySelector("[data-go]")?.click(),
      j: () => top_("quests"),
      c: () => top_("cal"),
      w: () => {
        drink(1);
        home();
      },
      f: tog,
      "+": () => $("zi").click(),
      "=": () => $("zi").click(),
      "-": () => $("zo").click(),
      0: zoomHome,
    }[e.key.toLowerCase()];
    if (!k) return;
    e.preventDefault();
    press = null;
    k();
  });
  /* sign-in */
  let was = "";
  const gate = () => {
    const s = Store.status(),
      t = $("sync");
    $("gate").hidden = !!s.data;
    if (s.data && $("splash").className != "load") $("splash").className = "gone";
    if (!s.data) $("splash").className = "";
    $("app").hidden = !s.data;
    $("gs").hidden = !!s.sheet;
    $("gb").disabled = !s.ready || s.busy;
    $("gb").textContent = s.busy ? "Reading your Sheet" : s.ready ? "Sign in with Google" : "Loading Google";
    $("gm").textContent = s.error;
    $("gc").hidden = !s.sheet;
    $("ga").hidden = !s.error;
    t.textContent = s.error
      ? "Check connection"
      : !s.signedIn
        ? s.unsaved
          ? "Sign in to save"
          : "Sign in"
        : s.unsaved || (s.busy && !s.data)
          ? "Saving"
          : "Saved";
    t.classList.toggle("warn", !!s.error || !s.signedIn);
  };
  Store.start(() => {
    digest();
    gate();
    const s = Store.status(),
      k = JSON.stringify([s.data && { ...s.data, at: 0 }, Store.rows()]);
    if (k != was) {
      was = k;
      home();
      const f = document.activeElement;
      if (dlg.open && !(dlg.contains(f) && f.matches("input,textarea"))) draw();
    } else if (dlg.open && st.at(-1)?.n == "sync") draw();
  });
  $("gate").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!Store.status().sheet && !Store.setSheet($("gl").value)) {
      $("gm").textContent = "That isn't a Google Sheet link. Copy it from the address bar with the Sheet open.";
      $("gl").focus();
      return;
    }
    gate();
    if (Store.status().signedIn) Store.sync();
    else Store.signIn(false);
  });
  $("ga").onclick = () => Store.signIn(true);
  $("gc").onclick = () => {
    $("gs").hidden = false;
    $("gl").focus();
    Store.forgetSheet();
    gate();
  };
  $("sync").onclick = () => {
    const s = Store.status();
    if (!s.signedIn && s.ready && !s.error) Store.signIn(false);
    else {
      v_out = false;
      top_("sync");
    }
  };
  digest();
  gate();
  opening();
  focus();
  idle();
  tick();
  setInterval(() => {
    tick();
    focus();
    cheer();
  }, 1000);
}
