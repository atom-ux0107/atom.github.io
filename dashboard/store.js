"use strict";
/* Google sign-in, reading the lecture Sheet, and saving to its "Dashboard" tab.
 *
 * This file is public, so it holds no personal data. The Sheet's address is typed in once
 * and stays on the device. The client ID below is meant to be public.
 *
 * The bot's own tabs are only ever read. Everything this page saves goes to one tab,
 * "Dashboard", one row per plan, reminder, day of water, or note. Rows are changed in place
 * and never removed, so two devices can't shift each other's row numbers.
 */
const Store = (() => {
  const CLIENT_ID = "244979309907-n1cbbh9ha2f7iuqa3dtkgtkukell55gv.apps.googleusercontent.com";
  const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
  const API = "https://sheets.googleapis.com/v4/spreadsheets/";
  const TAB = "Dashboard";
  const HEADER = ["Key", "Type", "Date", "Time", "Class", "Text", "Done", "Updated (UTC)"];
  const SAVED = { sheet: "dash-sheet", token: "dash-token", sheetData: "dash-data", rows: "dash-rows" };

  const read = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
  };
  const write = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
  };

  let sheet = read(SAVED.sheet, "");
  let token = read(SAVED.token, null); // {value, until}
  let data = read(SAVED.sheetData, null); // what the bot keeps: timetable, log, pauses
  let rows = read(SAVED.rows, {}); // what this page keeps; pending = not in the Sheet yet
  let error = "";
  let busy = null;
  let client = null;
  let saveTimer = 0;
  let onchange = () => {};

  const hasToken = () => !!token && token.until > Date.now();
  const pending = () => Object.keys(rows).filter(k => rows[k].pending);
  const status = () => ({
    sheet, data, error,
    ready: !!client,
    signedIn: hasToken(),
    busy: !!busy,
    unsaved: pending().length,
  });

  // ---- sign-in -------------------------------------------------------------------

  const loadGoogle = () => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => {
      client = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        callback: gotToken,
        error_callback: e => {
          error = e.type === "popup_failed_to_open"
            ? "The browser blocked Google's window. Allow pop-ups for this page, then try again."
            : "Sign-in was closed before it finished.";
          onchange();
        },
      });
      onchange();
    };
    s.onerror = () => {
      s.remove();
      error = "Can't reach Google. Check the internet connection.";
      onchange();
    };
    document.head.append(s);
  };

  const gotToken = r => {
    if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
      error = "Google didn't give access to Sheets. Sign in again and tick the Google Sheets box.";
      onchange();
      return;
    }
    token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
    write(SAVED.token, token);
    error = "";
    sync();
  };

  /** Must run straight from a tap, or the browser blocks Google's window. */
  const signIn = chooseAccount => {
    if (!client) return;
    error = "";
    client.requestAccessToken({ prompt: chooseAccount ? "select_account" : "" });
  };

  const forgetToken = () => {
    token = null;
    localStorage.removeItem(SAVED.token);
  };

  /** Forget everything on this device. The Sheet keeps what was saved to it. */
  const signOut = () => {
    if (token && window.google) google.accounts.oauth2.revoke(token.value, () => {});
    Object.values(SAVED).forEach(k => localStorage.removeItem(k));
    location.reload();
  };

  const setSheet = link => {
    const m = /\/spreadsheets\/d\/([\w-]{20,})/.exec(link) || /^([\w-]{20,})$/.exec(link.trim());
    if (!m) return false;
    if (m[1] !== sheet) {
      sheet = m[1];
      write(SAVED.sheet, sheet);
      data = null;
      rows = {};
      localStorage.removeItem(SAVED.sheetData);
      localStorage.removeItem(SAVED.rows);
    }
    return true;
  };

  const forgetSheet = () => {
    sheet = "";
    localStorage.removeItem(SAVED.sheet);
    error = "";
  };

  // ---- talking to the Sheet --------------------------------------------------------

  const call = async (path, body, method = "POST") => {
    const r = await fetch(API + sheet + path, {
      method: body ? method : "GET",
      headers: {
        Authorization: "Bearer " + token.value,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
    if (r.ok) return r.json();
    if (r.status === 401) forgetToken();
    const e = new Error((await r.json().catch(() => null))?.error?.message || r.statusText);
    e.status = r.status;
    throw e;
  };

  const explain = e => {
    if (e.status === 401) return "";
    if (e.status === 404) return "No Sheet at that address.";
    if (e.status === 403 && /disabled|not been used/i.test(e.message)) {
      return "The Google Sheets API is off in the project that made the Client ID.";
    }
    if (e.status === 403) return "This Google account can't open the Sheet. Choose the account that owns it.";
    if (e.status) return "Google Sheets said: " + e.message;
    return "Offline. Changes are kept on this device.";
  };

  const cell = v => String(v ?? "").trim();

  const readBotTabs = tabs => {
    const bot = tabs._BotState || [];
    const next = { weekly: tabs.Weekly || [], log: tabs.Lectures || [], at: Date.now() };
    if (bot.length || !data) {
      const kv = Object.fromEntries(bot.map(r => [cell(r[0]), cell(r[1])]));
      next.pauses = kv.pauses || "[]";
      next.added = Object.keys(kv).filter(k => k.startsWith("day_source:")).map(k => [k.slice(11), kv[k]]);
      next.waiting = (tabs._Reminders || []).map(r => [r[1], r[3], r[4], r[2], r[6], r[5]].map(cell));
    } else {
      // The bot empties these tabs for a moment each time it rewrites them.
      next.pauses = data.pauses;
      next.added = data.added;
      next.waiting = data.waiting;
    }
    data = next;
    write(SAVED.sheetData, data);
  };

  const fromRow = r => ({
    type: cell(r[1]), date: cell(r[2]), time: cell(r[3]), cls: cell(r[4]),
    text: String(r[5] ?? ""), done: cell(r[6]), upd: cell(r[7]),
  });
  const toRow = (k, x) => [k, x.type, x.date || "", x.time || "", x.cls || "", x.text || "", x.done || "", x.upd];

  /** Newest version of each row wins, whichever device wrote it. */
  const merge = values => {
    values.forEach(r => {
      const k = cell(r[0]);
      const theirs = fromRow(r);
      if (k && (!rows[k] || theirs.upd > rows[k].upd)) rows[k] = theirs;
    });
    write(SAVED.rows, rows);
  };

  const savePending = async (hasTab, values) => {
    const keys = pending();
    if (!keys.length) return;
    if (!hasTab) {
      await call(":batchUpdate", { requests: [{ addSheet: { properties: { title: TAB } } }] });
      await call(`/values/${TAB}!A1?valueInputOption=RAW`, { values: [HEADER] }, "PUT");
    }
    const line = {};
    values.forEach((r, i) => { line[cell(r[0])] = i + 2; });
    const sent = Object.fromEntries(keys.map(k => [k, rows[k].upd]));
    const change = keys.filter(k => line[k]);
    const add = keys.filter(k => !line[k]);
    if (change.length) {
      await call("/values:batchUpdate", {
        valueInputOption: "RAW",
        data: change.map(k => ({ range: `${TAB}!A${line[k]}:H${line[k]}`, values: [toRow(k, rows[k])] })),
      });
    }
    if (add.length) {
      await call(`/values/${TAB}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        values: add.map(k => toRow(k, rows[k])),
      });
    }
    // Anything typed while this was being sent stays pending.
    keys.forEach(k => { if (rows[k].upd === sent[k]) delete rows[k].pending; });
    write(SAVED.rows, rows);
  };

  const doSync = async () => {
    const meta = await call("?fields=sheets.properties.title");
    const have = meta.sheets.map(s => s.properties.title);
    if (!have.includes("Weekly") || !have.includes("Lectures")) {
      const e = new Error("this isn't the lecture Sheet, it has no Weekly or Lectures tab");
      e.status = 400;
      throw e;
    }
    const want = { Weekly: "A2:F", Lectures: "A2:I", _BotState: "A2:B", _Reminders: "A2:N", [TAB]: "A2:H" };
    const names = Object.keys(want).filter(t => have.includes(t));
    const got = await call("/values:batchGet?" + names.map(t => `ranges=${t}!${want[t]}`).join("&"));
    const tabs = Object.fromEntries(names.map((t, i) => [t, got.valueRanges[i].values || []]));
    readBotTabs(tabs);
    merge(tabs[TAB] || []);
    await savePending(have.includes(TAB), tabs[TAB] || []);
  };

  /** Read the Sheet, then save what's waiting. One at a time. */
  const sync = () => {
    if (busy) return busy;
    if (!sheet || !hasToken()) { onchange(); return Promise.resolve(); }
    busy = doSync()
      .then(() => { error = ""; }, e => { error = explain(e); })
      .finally(() => {
        busy = null;
        onchange();
        if (!error && pending().length) saveSoon();
      });
    onchange();
    return busy;
  };

  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(sync, 1200);
  };

  /** Change one row. It is on this device at once and in the Sheet shortly after. */
  const put = (key, fields) => {
    const before = rows[key]?.upd || "";
    let upd = new Date().toISOString();
    if (upd <= before) upd = new Date(Date.parse(before) + 1).toISOString();
    rows[key] = { ...rows[key], ...fields, upd, pending: true };
    write(SAVED.rows, rows);
    onchange();
    saveSoon();
  };

  const start = changed => {
    onchange = changed;
    const m = /^#sheet=([\w-]{20,})$/.exec(location.hash);
    if (m) {
      setSheet(m[1]);
      history.replaceState(null, "", location.pathname);
    }
    loadGoogle();
    sync();
    setInterval(() => { if (!document.hidden) sync(); }, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
    window.addEventListener("online", () => { if (client) sync(); else loadGoogle(); });
  };

  return { start, status, signIn, signOut, setSheet, forgetSheet, sync, put, rows: () => rows };
})();
