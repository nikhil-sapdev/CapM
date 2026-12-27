// Shows the uploaded images that no tutorial uses, so you can delete them.
import { el, callWorker, errorText, handleAuthError } from "./admin-lib.js";

var IMG_RE = /\/assets\/uploads\/([a-z0-9][a-z0-9.-]*\.(?:png|jpe?g|gif|webp|svg))/gi;

// The names of the images that at least one tutorial uses.
function usedNames(posts) {
  var used = {};
  posts.forEach(function (post) {
    var text = String(post.content || "");
    var match;
    IMG_RE.lastIndex = 0;
    while ((match = IMG_RE.exec(text))) used[match[1].toLowerCase()] = true;
  });
  return used;
}

function sizeText(bytes) {
  var n = Number(bytes);
  if (!n) return "";
  if (n < 1024) return n + " B";
  return Math.round(n / 1024) + " KB";
}

export function initUploads() {
  var posts = el("postList");
  var actions = document.querySelector(".list-actions");
  if (!posts || !actions || el("unusedButton")) return;

  var button = document.createElement("button");
  button.type = "button";
  button.className = "ghost";
  button.id = "unusedButton";
  button.textContent = "Unused files";
  actions.insertBefore(button, el("newButton"));

  var panel = document.createElement("section");
  panel.id = "unusedPanel";
  panel.className = "unused";
  panel.hidden = true;
  var title = document.createElement("h2");
  title.className = "unused-title";
  title.textContent = "Files no tutorial uses";
  var note = document.createElement("p");
  note.className = "small";
  note.id = "unusedNote";
  var list = document.createElement("ul");
  list.className = "files-list";
  list.id = "unusedList";
  panel.appendChild(title);
  panel.appendChild(note);
  panel.appendChild(list);
  posts.parentNode.insertBefore(panel, posts.nextSibling);

  var loading = false;

  function render(items) {
    el("unusedList").replaceChildren();
    if (!items.length) {
      el("unusedNote").textContent = "No files found. Every uploaded image is in use.";
      return;
    }
    el("unusedNote").textContent = items.length + (items.length === 1
      ? " file is not used. Remove it to save space."
      : " files are not used. Remove them to save space.");
    items.forEach(function (item) {
      var row = document.createElement("li");
      row.className = "file";
      var name = document.createElement("span");
      name.className = "file-name";
      name.textContent = item.name + (item.size ? " · " + sizeText(item.size) : "");
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost danger";
      remove.textContent = "Remove";
      remove.addEventListener("click", function () { removeFile(item, remove); });
      row.appendChild(name);
      row.appendChild(remove);
      el("unusedList").appendChild(row);
    });
  }

  async function load() {
    if (loading) return;
    loading = true;
    el("unusedNote").textContent = "Loading...";
    el("unusedList").replaceChildren();
    try {
      var postsData = await callWorker("/posts", null, "GET");
      var filesData = await callWorker("/uploads", null, "GET");
      var used = usedNames(Array.isArray(postsData.posts) ? postsData.posts : []);
      var files = Array.isArray(filesData.files) ? filesData.files : [];
      render(files.filter(function (file) {
        return !used[String(file.name).toLowerCase()];
      }));
    } catch (error) {
      handleAuthError(error);
      el("unusedNote").textContent = "Cannot load the files: " + errorText(error);
    }
    loading = false;
  }

  async function removeFile(item, buttonNode) {
    if (!confirm("Remove " + item.name + "? The file goes out of GitHub. This cannot be undone here.")) {
      return;
    }
    buttonNode.disabled = true;
    buttonNode.textContent = "Removing";
    try {
      await callWorker("/delete-file", { path: "src/assets/uploads/" + item.name });
    } catch (error) {
      handleAuthError(error);
      buttonNode.disabled = false;
      buttonNode.textContent = "Remove";
      el("unusedNote").textContent = "Could not remove the file: " + errorText(error);
      return;
    }
    await load();
    el("unusedNote").textContent = "Removed " + item.name + ". The site rebuilds in about a minute.";
  }

  button.addEventListener("click", function () {
    var open = panel.hidden;
    panel.hidden = !open;
    button.textContent = open ? "Hide unused files" : "Unused files";
    if (open) load();
  });

  el("refreshButton").addEventListener("click", function () {
    if (!panel.hidden) load();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUploads);
} else {
  initUploads();
}
