/* Future Elite HQ - login, first-run forms and the team roster.
   Plain browser JavaScript, no build step. Talks to the same API it is served from. */

(() => {
  "use strict";

  const TOKEN_KEY = "fe_token";

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || null,
    me: null,
    department: "Cybersecurity",
  };

  const $ = (id) => document.getElementById(id);
  const views = ["login", "password", "profile", "admin", "member"];

  // ------------------------------------------------------------------- http

  async function api(path, options = {}) {
    const { method = "GET", body } = options;
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (state.token) headers.Authorization = "Bearer " + state.token;

    let response;
    try {
      response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      return { ok: false, status: 0, data: null };
    }

    let data = null;
    if (response.status !== 204) {
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
    }

    if (response.status === 401 && state.token && path !== "/api/auth/login") {
      signOut("Your session ended. Sign in again.");
    }

    return { ok: response.ok, status: response.status, data };
  }

  function messageOf(result, fallback) {
    if (result.status === 0) return "Cannot reach the server. Check your connection and try again.";
    const data = result.data || {};
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const first = data.errors[0];
      const location = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : "";
      return location ? location + ": " + first.msg : String(first.msg);
    }
    if (typeof data.detail === "string" && data.detail) return data.detail;
    return fallback;
  }

  // ------------------------------------------------------------------- view

  function show(name) {
    views.forEach((view) => {
      $("view-" + view).hidden = view !== name;
    });
    const signedIn = Boolean(state.token && state.me);
    $("session-bar").hidden = !signedIn;
  }

  function setSession(member) {
    if (!member) return;
    $("session-name").textContent = member.display_name || member.username;
    $("session-role").textContent = member.role || "Member";
    $("session-role").hidden = Boolean(member.is_admin);
    $("brand-sub").textContent = state.department;
  }

  function showError(element, message) {
    element.textContent = message;
    element.hidden = false;
  }

  function clearError(element) {
    element.textContent = "";
    element.hidden = true;
  }

  let toastTimer = null;
  function toast(message) {
    const element = $("toast");
    element.textContent = message;
    element.hidden = false;
    element.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      element.classList.remove("show");
      toastTimer = window.setTimeout(() => {
        element.hidden = true;
      }, 200);
    }, 3200);
  }

  function busy(button, isBusy, label) {
    if (isBusy) {
      button.dataset.label = button.textContent;
      button.textContent = label || "Working...";
      button.disabled = true;
    } else {
      button.textContent = button.dataset.label || button.textContent;
      button.disabled = false;
    }
  }

  // ------------------------------------------------------------------- auth

  function signOut(message) {
    state.token = null;
    state.me = null;
    localStorage.removeItem(TOKEN_KEY);
    $("login-form").reset();
    clearError($("login-error"));
    show("login");
    $("login-username").focus();
    if (message) toast(message);
  }

  async function refreshMe() {
    const result = await api("/api/me");
    if (!result.ok) {
      if (result.status !== 401) toast(messageOf(result, "Could not load your account."));
      return;
    }
    route(result.data);
  }

  function route(member) {
    state.me = member;
    setSession(member);
    if (member.must_change_password) {
      $("password-form").reset();
      clearError($("password-error"));
      show("password");
      $("password-current").focus();
      return;
    }
    if (!member.profile_completed) {
      fillProfileForm(member);
      show("profile");
      $("profile-student-code").focus();
      return;
    }
    if (member.is_admin) {
      show("admin");
      loadAdminRoster();
      return;
    }
    show("member");
    renderMemberView(member);
  }

  // ------------------------------------------------------------------ login

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("login-submit");
    const username = $("login-username").value.trim();
    const password = $("login-password").value;

    clearError($("login-error"));
    if (!username || !password) {
      showError($("login-error"), "Enter your username and password.");
      return;
    }

    busy(button, true, "Signing in...");
    const result = await api("/api/auth/login", {
      method: "POST",
      body: { username, password },
    });
    busy(button, false);

    if (!result.ok) {
      showError(
        $("login-error"),
        result.status === 401
          ? "Wrong username or password."
          : messageOf(result, "Could not sign you in."),
      );
      return;
    }

    state.token = result.data.token;
    localStorage.setItem(TOKEN_KEY, state.token);
    $("login-password").value = "";
    const notice = result.data.away_notice;
    route(result.data.member);
    if (notice && typeof notice.days_away === "number") {
      const days = Math.max(1, Math.round(notice.days_away));
      toast("Welcome back. It has been " + days + " days since you last opened the app.");
    }
  });

  // --------------------------------------------------------------- password

  $("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError($("password-error"));

    const current = $("password-current").value;
    const next = $("password-new").value;
    const confirm = $("password-confirm").value;

    if (next.length < 10) {
      showError($("password-error"), "The new password needs at least 10 characters.");
      return;
    }
    if (next !== confirm) {
      showError($("password-error"), "The two new passwords do not match.");
      return;
    }
    if (next === current) {
      showError($("password-error"), "The new password must be different from the current one.");
      return;
    }

    const button = event.target.querySelector("button[type=submit]");
    busy(button, true, "Saving...");
    const result = await api("/api/me/password", {
      method: "PATCH",
      body: { current_password: current, new_password: next },
    });
    busy(button, false);

    if (!result.ok) {
      showError(
        $("password-error"),
        result.status === 403
          ? "That current password is not right."
          : messageOf(result, "Could not change your password."),
      );
      return;
    }

    toast("Password updated.");
    await refreshMe();
  });

  // ---------------------------------------------------------------- profile

  function fillProfileForm(member) {
    $("profile-name").value = member.display_name || "";
    $("profile-student-code").value = member.student_code || "";
    $("profile-phone").value = member.phone || "";
    $("profile-section").value = member.section || "";
    $("profile-department").value = member.department || state.department;
    clearError($("profile-error"));
  }

  $("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError($("profile-error"));

    const payload = {
      student_code: $("profile-student-code").value.trim(),
      phone: $("profile-phone").value.trim(),
      section: $("profile-section").value.trim(),
    };
    const name = $("profile-name").value.trim();
    if (name) payload.display_name = name;

    if (!payload.student_code || !payload.phone || !payload.section) {
      showError($("profile-error"), "Student code, phone and section are all required.");
      return;
    }

    const button = event.target.querySelector("button[type=submit]");
    busy(button, true, "Saving...");
    const result = await api("/api/me/profile", { method: "PATCH", body: payload });
    busy(button, false);

    if (!result.ok) {
      showError($("profile-error"), messageOf(result, "Could not save your details."));
      return;
    }

    toast("Details saved.");
    route(result.data);
  });

  // ------------------------------------------------------------------ admin

  function initials(name) {
    return String(name || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  }

  function cell(row, text, className) {
    const element = document.createElement("td");
    if (className) element.className = className;
    element.textContent = text;
    row.appendChild(element);
    return element;
  }

  function whoCell(row, member) {
    const element = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "who";

    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = initials(member.display_name);

    const text = document.createElement("div");
    text.className = "who-text";

    const name = document.createElement("span");
    name.className = "who-name";
    name.textContent = member.display_name || member.username;
    if (member.is_admin) {
      const badge = document.createElement("span");
      badge.className = "chip";
      badge.textContent = "Leader";
      name.appendChild(document.createTextNode(" "));
      name.appendChild(badge);
    }
    text.appendChild(name);

    const contact = [member.student_code, member.phone].filter(Boolean).join(" \u00b7 ");
    if (contact) {
      const sub = document.createElement("span");
      sub.className = "who-sub";
      sub.textContent = contact;
      text.appendChild(sub);
    }

    wrap.append(avatar, text);
    element.appendChild(wrap);
    row.appendChild(element);
  }

  function formatSeen(value) {
    if (!value) return "never";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "never";

    const minutes = Math.round((Date.now() - date.getTime()) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes + "m ago";
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours + "h ago";
    const days = Math.round(hours / 24);
    if (days < 30) return days + "d ago";
    return date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  }

  async function loadAdminRoster() {
    $("admin-sub").textContent = "Department: " + state.department;
    const result = await api("/api/admin/members");
    if (!result.ok) {
      if (result.status !== 401) toast(messageOf(result, "Could not load the roster."));
      return;
    }

    const members = (result.data && result.data.members) || [];
    const body = $("admin-rows");
    body.replaceChildren();
    members.forEach((member) => {
      const row = document.createElement("tr");
      whoCell(row, member);
      cell(row, member.username);
      cell(row, member.role || "-", member.role ? "" : "muted");
      cell(row, member.section || "-", member.section ? "" : "muted");
      cell(row, member.desk_slot ? String(member.desk_slot) : "-", member.desk_slot ? "" : "muted");
      cell(row, formatSeen(member.last_seen_at), member.last_seen_at ? "" : "muted");
      body.appendChild(row);
    });

    $("admin-count").textContent = String(members.length);
    $("admin-empty").hidden = members.length > 0;
  }

  $("admin-refresh").addEventListener("click", () => loadAdminRoster());

  $("add-member-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError($("add-error"));
    $("password-reveal").hidden = true;

    const payload = {
      display_name: $("add-name").value.trim(),
      username: $("add-username").value.trim().toLowerCase(),
    };
    const role = $("add-role").value.trim();
    const section = $("add-section").value.trim();
    const email = $("add-email").value.trim();
    if (role) payload.role = role;
    if (section) payload.section = section;
    if (email) payload.email = email;

    if (!payload.display_name || !payload.username) {
      showError($("add-error"), "A name and a username are required.");
      return;
    }

    const button = event.target.querySelector("button[type=submit]");
    busy(button, true, "Creating...");
    const result = await api("/api/admin/members", { method: "POST", body: payload });
    busy(button, false);

    if (!result.ok) {
      showError($("add-error"), messageOf(result, "Could not create the member."));
      return;
    }

    const created = result.data.member;
    $("reveal-title").textContent = "Password for " + created.display_name;
    $("reveal-code").textContent = result.data.password;
    $("password-reveal").hidden = false;
    $("add-member-form").reset();
    toast("Member created. Copy the password now.");
    loadAdminRoster();
  });

  $("reveal-copy").addEventListener("click", async () => {
    const text = $("reveal-code").textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast("Password copied.");
    } catch (error) {
      const range = document.createRange();
      range.selectNodeContents($("reveal-code"));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      toast("Press Ctrl+C or Cmd+C to copy.");
    }
  });

  // ----------------------------------------------------------------- member

  function fact(list, label, value) {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value || "-";
    if (!value) detail.className = "muted";
    list.append(term, detail);
  }

  function renderMemberView(member) {
    $("member-sub").textContent = "Department: " + state.department;

    const facts = $("member-facts");
    facts.replaceChildren();
    fact(facts, "Name", member.display_name);
    fact(facts, "Username", member.username);
    fact(facts, "Role", member.role);
    fact(facts, "Department", member.department || state.department);
    fact(facts, "Section", member.section);
    fact(facts, "Desk", member.desk_slot ? String(member.desk_slot) : "");
    fact(facts, "Student code", member.student_code);
    fact(facts, "Phone", member.phone);

    loadMemberRoster();
  }

  async function loadMemberRoster() {
    const result = await api("/api/members");
    if (!result.ok) {
      if (result.status !== 401) toast(messageOf(result, "Could not load the team."));
      return;
    }

    const members = (result.data && result.data.members) || [];
    const body = $("member-rows");
    body.replaceChildren();
    members.forEach((member) => {
      const row = document.createElement("tr");
      whoCell(row, member);
      cell(row, member.username);
      cell(row, member.role || "-", member.role ? "" : "muted");
      cell(row, member.section || "-", member.section ? "" : "muted");
      cell(row, member.desk_slot ? String(member.desk_slot) : "-", member.desk_slot ? "" : "muted");
      body.appendChild(row);
    });
    $("member-count").textContent = String(members.length);
  }

  $("member-refresh").addEventListener("click", () => loadMemberRoster());

  // ------------------------------------------------------------------- boot

  $("logout-button").addEventListener("click", () => signOut("Signed out."));

  async function boot() {
    const meta = await api("/api/meta");
    if (meta.ok && meta.data && meta.data.department) {
      state.department = meta.data.department;
      $("profile-department").value = state.department;
      $("brand-sub").textContent = state.department;
    }

    if (!state.token) {
      show("login");
      $("login-username").focus();
      return;
    }
    await refreshMe();
  }

  boot();
})();
