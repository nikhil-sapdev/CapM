// The list of published tutorials. It can open one for editing or delete it.
import {
  el,
  showStatus,
  showStatusNodes,
  clearStatus,
  link,
  callWorker,
  errorText,
  handleAuthError,
} from "./admin-lib.js";

export function initPosts(options) {
  var opts = options || {};
  var onEdit = typeof opts.onEdit === "function" ? opts.onEdit : function () {};
  var onDeleted = typeof opts.onDeleted === "function" ? opts.onDeleted : function () {};

  var items = [];
  var editingSlug = "";
  var loading = false;

  function render() {
    var list = el("postList");
    list.replaceChildren();

    if (!items.length) {
      var empty = document.createElement("li");
      empty.className = "post empty";
      empty.textContent = loading ? "Loading..." : "No tutorials yet. Write one below.";
      list.appendChild(empty);
      return;
    }

    items.forEach(function (post) {
      var li = document.createElement("li");
      li.className = "post" + (post.slug === editingSlug ? " current" : "");

      var info = document.createElement("div");
      info.className = "post-info";
      var title = document.createElement("strong");
      title.textContent = post.title || post.slug;
      var meta = document.createElement("span");
      meta.className = "small";
      meta.textContent = (post.date ? post.date + " · " : "") + "/tutorials/" + post.slug + "/";
      info.appendChild(title);
      info.appendChild(meta);

      var actions = document.createElement("div");
      actions.className = "post-actions";

      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "ghost";
      edit.textContent = post.slug === editingSlug ? "Opening" : "Edit";
      edit.disabled = post.slug === editingSlug;
      edit.addEventListener("click", function () { onEdit(post); });

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost danger";
      remove.textContent = "Delete";
      remove.addEventListener("click", function () { removePost(post); });

      actions.appendChild(edit);
      actions.appendChild(remove);
      li.appendChild(info);
      li.appendChild(actions);
      list.appendChild(li);
    });
  }

  async function load() {
    var status = el("postsStatus");
    loading = true;
    showStatus(status, "info", "Loading your tutorials...");
    try {
      var data = await callWorker("/posts", null, "GET");
      items = Array.isArray(data.posts) ? data.posts : [];
      loading = false;
      render();
      clearStatus(status);
    } catch (error) {
      loading = false;
      items = [];
      render();
      handleAuthError(error);
      if (error && error.status === 404) {
        showStatus(status, "err", "The server does not know /posts yet. Put the new worker/index.js in Cloudflare, deploy it, then press Refresh.");
      } else {
        showStatus(status, "err", "Cannot load the tutorials: " + errorText(error));
      }
    }
  }

  async function removePost(post) {
    var status = el("postsStatus");
    var name = post.title || post.slug;
    if (!confirm("Delete \"" + name + "\"? The page goes away after the site rebuilds. This cannot be undone here.")) {
      return;
    }
    showStatus(status, "info", "Deleting \"" + name + "\"...");
    try {
      var result = await callWorker("/delete", { slug: post.slug });
      if (post.slug === editingSlug) onDeleted(post.slug);
      var parts = [document.createTextNode("Deleted \"" + name + "\". The site rebuilds in about a minute.")];
      if (result && result.commitUrl) {
        parts.push(document.createTextNode(" "));
        parts.push(link(result.commitUrl, "See the commit"));
      }
      await load();
      showStatusNodes(status, "ok", parts);
    } catch (error) {
      handleAuthError(error);
      showStatus(status, "err", "Delete failed: " + errorText(error));
    }
  }

  function setEditing(slug) {
    editingSlug = slug || "";
    render();
  }

  el("refreshButton").addEventListener("click", function () { load(); });

  return { load: load, setEditing: setEditing, remove: removePost };
}
