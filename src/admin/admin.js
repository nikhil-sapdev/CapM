import {
  el,
  showView,
  showStatus,
  clearStatus,
  setSession,
  sessionToken,
  configured,
  callWorker,
  errorText,
  loginMessages,
  gotoLogin,
} from "./admin-lib.js";
import { initEditor } from "./admin-editor.js";
import { initPosts } from "./admin-posts.js";
import { initPublishDialog } from "./admin-publish.js";

var posts = null;

// The page shows one section at a time: the list, or the editor.
function showScreen(name) {
  var list = name === "list";
  el("listScreen").hidden = !list;
  el("formScreen").hidden = list;
  window.scrollTo(0, 0);
}

var editor = initEditor({
  onChanged: function (slug) {
    if (!posts) return;
    posts.setEditing(slug);
    posts.load();
  },
});

posts = initPosts({
  onEdit: function (post) {
    showScreen("form");
    editor.startEditing(post);
  },
  onDeleted: function () { editor.resetForm(); },
});

async function boot() {
  el("postDate").value = new Date().toISOString().slice(0, 10);

  if (!configured()) {
    showView("config");
    return;
  }

  editor.wire();
  initPublishDialog();

  el("backButton").addEventListener("click", function () {
    showScreen("list");
  });

  // The New tutorial button stays in the list. The editor resets the form for it.
  el("listScreen").addEventListener("click", function (event) {
    if (!event.target.closest || !event.target.closest("#newButton")) return;
    event.stopPropagation();
    event.preventDefault();
    if (!confirm("Start a new tutorial? Text that is not published is lost.")) return;
    editor.resetForm();
    showScreen("form");
    el("postTitle").focus();
  }, true);

  el("signOutButton").addEventListener("click", function () {
    setSession("");
    el("userLabel").textContent = "";
    posts.setEditing("");
    showView("login");
    clearStatus(el("loginStatus"));
  });

  var hash = location.hash || "";
  if (hash.indexOf("session=") !== -1) {
    var params = new URLSearchParams(hash.replace(/^#/, ""));
    var ticket = params.get("session");
    var login = params.get("login") || "";
    history.replaceState(null, "", location.pathname + location.search);
    if (ticket) {
      setSession(ticket);
      editor.show(login);
    }
  } else if (hash.indexOf("error=") !== -1) {
    var errorCode = new URLSearchParams(hash.replace(/^#/, "")).get("error");
    history.replaceState(null, "", location.pathname + location.search);
    showView("login");
    showStatus(el("loginStatus"), "err", loginMessages()[errorCode] || "Sign-in failed. Try again.");
  }

  var token = sessionToken();
  if (token && el("editorView").hidden) {
    showView("login");
    try {
      var me = await callWorker("/me", null, "GET");
      editor.show(me.login);
    } catch (error) {
      setSession("");
      if (error.status !== 401) {
        showStatus(el("loginStatus"), "err", "Cannot reach the server: " + errorText(error));
      }
    }
  } else if (!token) {
    showView("login");
  }

  el("loginLink").addEventListener("click", function (event) {
    event.preventDefault();
    gotoLogin();
  });
}

boot().catch(function (error) {
  console.error(error);
  showView("config");
});
