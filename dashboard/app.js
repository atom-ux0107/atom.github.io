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
    cache = new Map();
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
  const addItem = (t, d, h) => Store.put("reminder|" + Date.now(), { type: "Reminder", date: d, time: h, text: t, done: "" }),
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
  const nextUp = () => {
    const n = now();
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
  const num = (h) => +h.slice(0, 2) + h.slice(3) / 60,
    H = (n) => n.getHours() + n.getMinutes() / 60;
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
    return `<button class="r ${run ? "now" : ""}" data-go="${l.key}"><span class="t">${l.start}</span><span class="x">${esc(l.bat)} ${esc(l.sub)}</span><span class="s">${at(l.date, l.end) <= n ? "Done" : run ? "Now" : has(l) ? "Planned" : "No plan"}</span></button>`;
  };
  const rrow = (x, full) =>
    `<div class="r ${x.ok ? "ok" : ""}"><span class="t">${esc(x.h)}</span><span class="x" title="${esc(x.t)}">${esc(x.t)}${full ? ` <small>${fmt(x.d)}</small>` : ""}</span><button class="ck" data-ck="${+x.i}" aria-pressed="${!!x.ok}" aria-label="Done: ${esc(x.t)}"><span class="box">${CK}</span></button>${full ? `<button class="ck" data-del="${+x.i}" aria-label="Delete ${esc(x.t)}">${X}</button>` : ""}</div>`;
  const erow = (a) => (a.f ? `<div class="r free">${a.f}</div>` : a.x ? rrow(a.x) : lrow(a.l));
  const fit = () => {
    const s = iso(now()),
      A = entries(s),
      h = $("list").clientHeight,
      n = now(),
      pre = off(s) ? `<div class="r free">Lectures paused</div>` : A.length ? "" : `<div class="r free">Nothing planned</div>`,
      room = h - (pre ? 52 : 0);
    let k = A.length,
      i0 = 0;
    if (k * 52 - 4 > room) {
      k = Math.max(1, Math.floor((room - 44) / 52));
      const c = A.findIndex((a) => (a.l ? at(s, a.l.end) > n : at(s, a.h) > n));
      i0 = Math.max(0, Math.min(c < 0 ? A.length : c, A.length - k));
    }
    $("list").innerHTML =
      pre +
      A.slice(i0, i0 + k)
        .map(erow)
        .join("") +
      (k < A.length ? `<button class="btn" style="width:100%" data-open="day">Show all ${A.length}</button>` : "");
  };
  /* popups */
  const dlg = $("dlg");
  let st = [];
  const per = (extra = 0) => Math.max(2, Math.min(8, Math.floor((innerHeight - 210 - extra) / 52)));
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
            return `<button class="cell ${d.getMonth() != cm.getMonth() ? "out" : ""} ${off(s) ? "of" : ""} ${s == t ? "td" : ""}" data-open="day" data-a="${s}" aria-label="${fmt(s)}, ${off(s) ? "day off" : l.length + " lectures"}, ${r.length} reminders"><span>${d.getDate()}</span><span class="dots">${l.map(() => "<i></i>").join("")}${r.map(() => `<i class="m"></i>`).join("")}</span></button>`;
          },
        ).join("")}</div>`,
        `<button class="btn sq" data-m="-1" aria-label="Previous month">${LT}</button><button class="btn sq" data-m="1" aria-label="Next month">${RT}</button>`,
      ];
    },
    week: (v) => {
      v.a ??= (nextUp() || { date: iso(now()) }).date;
      const ds = wk(mon(D(v.a))),
        l = day(v.a);
      return [
        "Lectures",
        `<div class="tabs">${ds.map((s) => `<button data-d="${s}" aria-pressed="${s == v.a}" aria-label="${fmt(s)}">${fmt(s, { weekday: "short" })}<br>${D(s).getDate()}</button>`).join("")}</div>` +
          (off(v.a)
            ? `<p class="s" style="padding:12px 0">Lectures paused, ${l.length} not held</p>`
            : live(v.a).map(lrow).join("") || `<p class="s" style="padding:12px 0">No lectures</p>`),
        `<button class="btn sq" data-w="-7" aria-label="Previous week">${LT}</button><button class="btn sq" data-w="7" aria-label="Next week">${RT}</button>`,
      ];
    },
    lec: (v) => {
      const l = day(v.a.slice(0, 10)).find((x) => x.key == v.a);
      if (!l) return ["Lecture", `<p class="s">This lecture is no longer in the timetable.</p>`];
      const r = last(l.sub, l.bat, l.key),
        o = other(l.bat),
        q = o && last(l.sub, o, l.key);
      return [
        `${esc(l.bat)} ${esc(l.sub)}`,
        `<p class="s" style="margin:-8px 0 12px">${fmt(l.date)}, ${l.start} to ${l.end}, room ${esc(l.room)}</p><div class="two"><div><p class="s">Last time${r ? ", " + fmt(r.d) : ""}</p><p>${r ? esc(r.t || "Left blank") : "Nothing logged"}</p></div>${o ? `<div><p class="s">${esc(o.slice(-2))} has reached</p><p>${q ? esc(q.t || "Left blank") : "Nothing logged"}</p></div>` : ""}</div><label for="plan">Plan for this lecture</label><textarea id="plan" rows="2" placeholder="What will you cover">${esc(plan(l))}</textarea><div class="ft">${q && q.t ? `<button class="btn" data-use>Use ${o.slice(-2)}'s topic</button>` : ""}<button class="btn" data-mv ${has(l) ? "" : "disabled"}>Move to next</button>${v.u ? `<button class="btn" data-undo>Undo</button>` : ""}</div><p class="s" role="status" id="msg" style="min-height:20px;margin-top:8px">${v.msg || ""}</p>`,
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
      `<form id="add"><label for="it">Remind me to</label><input id="it" required maxlength="80" placeholder="Collect OOP journals"><div class="two" style="margin-top:12px"><div><label for="id">Day</label><input type="date" id="id" required value="${v.a || iso(now())}"></div><div><label for="im">Time</label><input type="time" id="im" required value="17:00"></div></div><button class="btn main">Add reminder</button></form>`,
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
        return `<button class="r two_" ${nx ? `data-go="${nx.key}"` : "disabled"}><span class="x">${esc(g.c)} ${esc(g.sub)}${g.lab && G[g.c + "|" + g.sub + "|false"] ? " lab" : ""} <small>${nx ? "next " + fmt(nx.date, { day: "numeric", month: "short" }) : "not planned"}</small><br><small>${esc(t)}</small></span></button>`;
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
              `<div class="r"><span class="t" style="width:52px">${fmt(r.d, { day: "numeric", month: "short" })}</span><span class="x" title="${esc(r.t)}">${esc(r.bat)} ${esc(r.sub)} <small>${esc(r.t)}</small></span></div>`,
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
    dlg.innerHTML = `<div class="dh">${st.length > 1 ? `<button class="btn sq" data-back aria-label="Back">${LT}</button>` : ""}<h3 id="dt" tabindex="-1">${t}</h3>${x || ""}<button class="btn sq" data-x aria-label="Close">${X}</button></div>${h}`;
  };
  const open = (n, a) => {
    st.push({ n, a });
    draw();
    if (!dlg.open) dlg.showModal();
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
      v.a = d.d;
      draw();
    } else if (d.w) {
      v.a = iso(add(D(v.a), +d.w));
      draw();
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
  dlg.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("it").value.trim();
    if (!t) return;
    addItem(t, $("id").value, $("im").value);
    const d = $("id").value;
    st.pop();
    if (!st.length) st = [{ n: "day", a: d }];
    draw();
    $("dt").focus();
  });
  /* main screen */
  let mode_ = "idle",
    cap = "",
    tm = 0;
  const strip = () => {
    if (mode_ != "idle" && mode_ != "say") return;
    const n = now(),
      l = nextUp();
    if (!l) {
      $("strip").innerHTML = `<p>No lectures coming up</p>`;
      return;
    }
    const a = at(l.date, l.start),
      b = at(l.date, l.end),
      run = n >= a,
      r = last(l.sub, l.bat, l.key);
    $("strip").innerHTML =
      `<div class="sp now"><div><p class="s one">${run ? "Teaching now" : "Next" + (l.date == iso(n) ? "" : ", " + fmt(l.date))}, ${l.start} to ${l.end}, ${esc(l.room)}</p><h3 class="one">${esc(l.bat)} ${esc(l.sub)}</h3></div><div style="text-align:right;flex:none"><p style="font-size:18px;line-height:28px">${run ? left(b - n) + " left" : "In " + left(a - n)}</p></div></div><div class="sp pl"><p class="one"><span class="s">Plan</span> ${esc(plan(l) || "nothing yet")} <span class="s">&nbsp; Last time</span> ${r ? esc(r.t || "left blank") : "no notes"}</p><button class="btn" data-go="${l.key}">${has(l) ? "Change plan" : "Write plan"}</button></div>`;
  };
  const water = () => {
    const n = glasses(iso(now()));
    $("wn").textContent = n + " of 8";
    $("lv").innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < n ? "f" : ""}"></i>`).join("");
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
      k = iso(n) + n.getMinutes();
    $("clock").textContent = n.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (k != seen) {
      const first = !seen;
      seen = k;
      home();
      const x = !first && items().find((x) => !x.ok && x.d == iso(n) && x.h == $("clock").textContent);
      if (x && mode_ != "hear") {
        set("say", x.t);
        clearTimeout(tm);
        tm = setTimeout(idle, 60000);
      }
    }
  };
  const untilWhen = () => {
    for (let i = 1, s = iso(add(now(), 1)); i < 120; i++, s = iso(add(D(s), 1)))
      if (live(s).length) return "Paused, back " + fmt(s);
    return "Paused until you resume";
  };
  const home = () => {
    if (!Store.status().data) return;
    const n = now(),
      t = iso(n);
    $("date").textContent = n.toLocaleDateString(
      "en-GB",
      innerWidth < 480
        ? { weekday: "short", day: "numeric", month: "short" }
        : { weekday: "long", day: "numeric", month: "long" },
    );
    const c = wk(mon(n)).flatMap(live).length;
    $("pause").textContent = off(t) ? untilWhen() : c + (c == 1 ? " lecture" : " lectures") + " this week";
    fit();
    strip();
    water();
    const u = entries(t).find((a) => !a.f && at(t, a.h) > n);
    $("nx").textContent = u ? u.h + " " + (u.l ? u.l.bat + " " + u.l.sub : u.x.t) : "Nothing left today";
    const due = items()
        .filter((x) => !x.ok)
        .sort((a, b) => (a.d + a.h < b.d + b.h ? -1 : 1)),
      x = due[0];
    $("rn").textContent = x ? x.t : "Nothing to remember";
    $("rt").textContent = x
      ? x.d + x.h < t + $("clock").textContent
        ? "Late"
        : x.d == t
          ? x.h
          : fmt(x.d, { day: "numeric", month: "short" })
      : "";
  };
  /* commands: the same function will take the words from the microphone */
  const time = (s) => {
    const m = s.match(/\bat (\d{1,2})(?:[:.](\d\d))? ?(am|pm)?\b/i);
    if (!m) return;
    let h = +m[1];
    const ap = (m[3] || "").toLowerCase();
    if ((ap == "pm" && h < 12) || (!ap && h < 7)) h += 12;
    if (ap == "am" && h == 12) h = 0;
    return h < 24 && (m[2] || 0) < 60 ? [String(h).padStart(2, 0) + ":" + (m[2] || "00"), m[0]] : undefined;
  };
  const run = (t) => {
    const q = t.toLowerCase();
    let m;
    if ((m = t.match(/remind me (?:to )?(.+)/i))) {
      let x = m[1],
        h = time(x),
        d = now();
      if (h) x = x.replace(h[1], "");
      if (/\btomorrow\b/i.test(x)) {
        d = add(d, 1);
        x = x.replace(/\btomorrow\b/i, "");
      }
      x = x
        .replace(/\btoday\b/i, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!x) return "Remind you to do what";
      const it = { i: Date.now(), t: x[0].toUpperCase() + x.slice(1, 80), d: iso(d), h: h ? h[0] : "17:00" };
      addItem(it.t, it.d, it.h);
      home();
      return `Reminder set, ${fmt(it.d)} at ${it.h}`;
    }
    if (/water|glass|drink|drank/.test(q)) {
      const n = drink(/remove|undo|less|minus/.test(q) ? -1 : 1);
      return `${n} of 8 glasses today`;
    }
    if (/focus|timer/.test(q)) {
      const stop = /stop|pause/.test(q);
      if (stop == !!fe) tog();
      return stop ? "Focus paused" : "Focus started, " + fl + " minutes";
    }
    if (/music|song|spotify|youtube/.test(q)) return "Music isn't connected yet";
    if (/calendar|month/.test(q)) {
      setTimeout(() => top_("cal"), 700);
      return "Opening your calendar";
    }
    if (/reminder/.test(q)) {
      setTimeout(() => top_("rem"), 700);
      return "Opening reminders";
    }
    if (/class|batch|behind/.test(q)) {
      setTimeout(() => top_("classes"), 700);
      return "Opening classes";
    }
    if (/note/.test(q)) {
      setTimeout(() => top_("note"), 700);
      return "Opening your note";
    }
    if (/next|now/.test(q)) {
      const n = now(),
        l = Array.from({ length: 60 }, (_, i) => live(iso(add(n, i))))
          .flat()
          .find((l) => at(l.date, l.start) > n);
      return l ? `${l.bat} ${l.sub} in ${left(at(l.date, l.start) - n)}, room ${l.room}` : "Nothing coming up";
    }
    if (/today|day/.test(q)) {
      setTimeout(() => top_("day"), 700);
      return "Opening today";
    }
    if (/lecture|plan|week/.test(q)) {
      setTimeout(() => top_("week"), 700);
      return "Opening lectures";
    }
    return "I don't know that one yet";
  };
  const set = (m, c) => {
    mode_ = m;
    cap = c;
    $("cap").textContent = c;
    $("core").setAttribute("aria-label", m == "hear" ? "Cancel command" : "Give a command");
  };
  const idle = () => {
    clearTimeout(tm);
    set("idle", "Tap for a command");
    strip();
  };
  const EXS = ["What's next", "I drank a glass of water", "Remind me to print notes at 5 pm", "Start focus", "Show my calendar"];
  const hear = () => {
    set("hear", "Ready");
    $("strip").innerHTML =
      `<form id="say"><input id="cmd" aria-label="Command" autocomplete="off" placeholder="Type a command"><button class="btn main">Send</button></form><div class="chips">${EXS.map((x) => `<button class="btn" data-say="${x}">${x}</button>`).join("")}</div>`;
    if (innerWidth >= 1000) $("cmd").focus();
  };
  const send = (t) => {
    t = t.trim();
    if (!t) return;
    set("think", t.length > 40 ? t.slice(0, 38) + "…" : t);
    $("strip").innerHTML = `<p class="s" style="text-align:center">Working on it</p>`;
    clearTimeout(tm);
    tm = setTimeout(() => {
      const r = run(t);
      set("say", r);
      strip();
      tm = setTimeout(idle, 4200);
    }, 900);
  };
  $("core").onclick = () => (mode_ == "hear" ? idle() : (clearTimeout(tm), hear()));
  $("strip").addEventListener("submit", (e) => {
    e.preventDefault();
    send($("cmd").value);
  });
  $("strip").addEventListener("click", (e) => {
    const b = e.target.closest("[data-say]");
    if (b) send(b.dataset.say);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key == "Escape" && mode_ == "hear" && !dlg.open) idle();
  });
  /* core */
  const cv = $("cv"),
    g = cv.getContext("2d"),
    still = matchMedia("(prefers-reduced-motion:reduce)");
  let S = 0,
    amp = 0.1,
    spd = 1,
    ph = 0,
    pt = 0;
  const size = () => {
    const r = cv.getBoundingClientRect(),
      d = Math.min(2, devicePixelRatio || 1);
    S = r.width;
    cv.width = cv.height = Math.max(1, Math.round(S * d));
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  const A = (h) => ((h - 12) / 24) * Math.PI * 2 - Math.PI / 2,
    ice = (a) => `rgba(143,227,247,${a})`;
  const arc = (r, a, b, w, c) => {
    g.beginPath();
    g.arc(0, 0, r, a, b);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  };
  const paint = (t) => {
    const dt = Math.min(0.05, (t - pt) / 1000 || 0);
    pt = t;
    const M = { idle: [0.12, 1], hear: [0.75, 1.6], think: [0.3, 7], say: [0.95, 1.6] }[mode_];
    amp += (M[0] - amp) * Math.min(1, dt * 6);
    spd += (M[1] - spd) * Math.min(1, dt * 5);
    ph += dt * spd;
    const R = S / 2,
      n = now(),
      s = iso(n),
      nh = H(n),
      T = t / 1000;
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(R, R);
    g.lineCap = "butt";
    const gr = g.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 0.62);
    gr.addColorStop(0, ice(0.13 + amp * 0.12));
    gr.addColorStop(1, ice(0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, R * 0.62, 0, 7);
    g.fill();
    for (let i = 0; i < 96; i++) {
      const a = A(i / 4),
        m = i % 24 == 0,
        h = i % 4 == 0;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985);
      g.lineTo(Math.cos(a) * R * (m ? 0.94 : h ? 0.955 : 0.97), Math.sin(a) * R * (m ? 0.94 : h ? 0.955 : 0.97));
      g.lineWidth = m ? 2 : 1;
      g.strokeStyle = ice(m ? 1 : h ? 0.7 : 0.35);
      g.stroke();
    }
    arc(R * 0.885, 0, 7, R * 0.05, ice(0.05));
    live(s).forEach((l) => {
      const e = num(l.end),
        b = num(l.start);
      arc(R * 0.885, A(b) + 0.008, A(e) - 0.008, R * 0.05, nh >= e ? ice(0.26) : nh >= b ? ice(1) : ice(0.6));
    });
    g.fillStyle = "#ffc46b";
    items().forEach((x) => {
      if (x.d != s || x.ok) return;
      const a = A(num(x.h));
      g.beginPath();
      g.arc(Math.cos(a) * R * 0.83, Math.sin(a) * R * 0.83, Math.max(2.5, R * 0.013), 0, 7);
      g.fill();
    });
    const a = A(nh);
    g.beginPath();
    g.moveTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8);
    g.lineTo(Math.cos(a) * R, Math.sin(a) * R);
    g.lineWidth = 2.5;
    g.strokeStyle = "#fff";
    g.stroke();
    g.font = `${Math.max(11, R * 0.05)}px Geist,sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = ice(0.75);
    [
      [0, "00"],
      [6, "06"],
      [12, "12"],
      [18, "18"],
    ].forEach(([h, x]) => {
      const a = A(h);
      g.fillText(x, Math.cos(a) * R * 0.775, Math.sin(a) * R * 0.775);
    });
    for (let i = 0; i < 3; i++)
      arc(R * 0.7, ph * 0.22 + i * 2.094, ph * 0.22 + i * 2.094 + 1.5, Math.max(2, R * 0.01), ice(0.85));
    for (let i = 0; i < 36; i++)
      arc(R * 0.665, -ph * 0.12 + i * 0.1745, -ph * 0.12 + i * 0.1745 + 0.09, R * 0.018, ice(i % 9 < 2 ? 0.9 : 0.28));
    for (let i = 0; i < 120; i++) {
      const an = (i / 120) * Math.PI * 2,
        v = (Math.sin(i * 0.35 + T * 5) + Math.sin(i * 0.11 - T * 3.1) + Math.sin(i * 0.73 + T * 7.3)) / 3,
        len = R * (0.012 + amp * 0.09 * (0.35 + 0.65 * Math.abs(v)));
      g.beginPath();
      g.moveTo(Math.cos(an) * (R * 0.565 - len * 0.5), Math.sin(an) * (R * 0.565 - len * 0.5));
      g.lineTo(Math.cos(an) * (R * 0.565 + len), Math.sin(an) * (R * 0.565 + len));
      g.lineWidth = Math.max(1, R * 0.008);
      g.strokeStyle = ice(Math.min(1, 0.5 + amp * 0.5));
      g.stroke();
    }
    arc(R * 0.49, -ph * 0.5, -ph * 0.5 + 0.9, 2, ice(0.8));
    arc(R * 0.49, -ph * 0.5 + Math.PI, -ph * 0.5 + Math.PI + 0.4, 2, ice(0.8));
    arc(R * 0.49, 0, 7, 1, ice(0.14));
    g.restore();
  };
  const loop = (t) => {
    if (!document.hidden && S) paint(still.matches ? 0 : t);
    requestAnimationFrame(loop);
  };
  const ro = new ResizeObserver(() => {
    size();
    home();
    if (dlg.open && !dlg.contains(document.activeElement?.closest("input,textarea"))) draw();
  });
  ro.observe(cv);
  /* controls */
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
    ["week", "Lectures", '<path d="M12 7v13M12 7c-2-2-5-2-9-2v13c4 0 7 0 9 2 2-2 5-2 9-2V5c-4 0-7 0-9 2z"/>'],
    ["rem", "Reminders", '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4"/>'],
    [
      "classes",
      "Classes",
      '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-4 2-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>',
    ],
    ["note", "Note", '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5"/>'],
  ]
    .map(([v, t, p]) => `<button data-open="${v}">${I(p)}${t}</button>`)
    .join("");
  /* sign-in */
  let was = "";
  const gate = () => {
    const s = Store.status(),
      t = $("sync");
    $("gate").hidden = !!s.data;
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
  size();
  focus();
  idle();
  tick();
  requestAnimationFrame(loop);
  setInterval(() => {
    tick();
    focus();
  }, 1000);
}
