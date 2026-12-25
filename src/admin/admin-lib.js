// Shared helpers for the admin page.
import { adminConfig } from "./admin-config.js";

export var SITE = "https://nikhil-sapdev.github.io/CapM";
export var SESSION_KEY = "capm-admin-session";
export var workerBase = String((adminConfig && adminConfig.workerUrl) || "").replace(/\/+$/, "");

export function el(id) { return document.getElementById(id); }

export function showStatus(node, kind, message) {
  node.className = "status show " + kind;
  node.textContent = message;
}

export function showStatusNodes(node, kind, nodes) {
  node.className = "status show " + kind;
  node.replaceChildren.apply(node, nodes);
}

export function clearStatus(node) {
  node.className = "status";
  node.textContent = "";
}

export function link(href, text) {
  var a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = text;
  return a;
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function configured() {
  return workerBase !== "" && workerBase !== "https://capm-admin.your-name.workers.dev";
}

export function showView(name) {
  el("configView").hidden = name !== "config";
  el("loginView").hidden = name !== "login";
  el("editorView").hidden = name !== "editor";
  el("signOutButton").hidden = name !== "editor";
}

export function sessionToken() {
  try {
    return localStorage.getItem(SESSION_KEY) || "";
  } catch (error) {
    return "";
  }
}

export function setSession(token) {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    // private mode: the session lasts until the tab closes
  }
}

export function gotoLogin() {
  var back = location.origin + location.pathname;
  location.href = workerBase + "/login?return=" + encodeURIComponent(back);
}

export function loginMessages() {
  return {
    "github-cancelled": "GitHub sign-in was cancelled.",
    "not-allowed": "This GitHub account is not an author for this site.",
    "github-token": "GitHub did not give a token. Try again.",
    "github-user": "GitHub did not say who you are. Try again.",
    "github": "GitHub sign-in failed. Try again.",
  };
}

export async function callWorker(path, payload, method) {
  var response = await fetch(workerBase + path, {
    method: method || "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + sessionToken(),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  var data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) {
    var fail = new Error((data && data.error) || "The server said " + response.status + ".");
    fail.status = response.status;
    throw fail;
  }
  return data || {};
}

export function errorText(error) {
  if (error && error.status === 401) return "Your sign-in ended. Sign in again.";
  return (error && error.message) || "Something went wrong.";
}

export function handleAuthError(error) {
  if (error && error.status === 401) {
    setSession("");
    showView("login");
    showStatus(el("loginStatus"), "err", "Your sign-in ended. Sign in again.");
  }
}
