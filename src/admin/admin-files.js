// The files panel in the editor. It lists the uploaded images that the post
// uses, and it can delete a wrong one from GitHub.
import { el, showStatus, callWorker, errorText, handleAuthError } from "./admin-lib.js";

var UPLOAD_RE = /\/assets\/uploads\/([a-z0-9][a-z0-9.-]*\.(?:png|jpe?g|gif|webp|svg))/gi;

function refs(text) {
  var out = [];
  var seen = {};
  var match;
  UPLOAD_RE.lastIndex = 0;
  while ((match = UPLOAD_RE.exec(String(text || "")))) {
    var name = match[1].toLowerCase();
    if (seen[name]) continue;
    seen[name] = true;
    out.push({ name: name, url: "/assets/uploads/" + name });
  }
  return out;
}

// Takes the picture out of the text: a Markdown image or an <img> tag.
function cut(text, url) {
  var escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var markdown = new RegExp("!\\[[^\\]]*\\]\\([^)\\s]*" + escaped + "\\s*\\)\\s*\\n?", "g");
  var tag = new RegExp("<img[^>]*src=[\"'][^\"']*" + escaped + "[\"'][^>]*>\\s*\\n?", "gi");
  return text.replace(markdown, "").replace(tag, "").replace(/\n{3,}/g, "\n\n");
}

export function initFiles() {
  var body = el("postBody");
  var drop = el("dropZone");
  if (!body || !drop || el("filesBox")) return;

  var box = document.createElement("div");
  box.className = "files";
  box.id = "filesBox";
  var title = document.createElement("p");
  title.className = "files-title";
  title.textContent = "Files in this tutorial";
  var list = document.createElement("ul");
  list.className = "files-list";
  list.id = "fileList";
  var note = document.createElement("p");
  note.className = "small";
  note.textContent = "Images in the text show here. Remove deletes the file from GitHub.";
  box.appendChild(title);
  box.appendChild(list);
  box.appendChild(note);
  drop.parentNode.insertBefore(box, drop.nextSibling);

  var lastText = null;

  function render() {
    if (body.value === lastText) return;
    lastText = body.value;
    var items = refs(lastText);
    list.replaceChildren();
    if (!items.length) {
      var empty = document.createElement("li");
      empty.className = "file empty";
      empty.textContent = "No images yet.";
      list.appendChild(empty);
      return;
    }
    items.forEach(function (item) {
      var row = document.createElement("li");
      row.className = "file";
      var name = document.createElement("span");
      name.className = "file-name";
      name.textContent = item.name;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost danger";
      remove.textContent = "Remove";
      remove.addEventListener("click", function () { removeFile(item); });
      row.appendChild(name);
      row.appendChild(remove);
      list.appendChild(row);
    });
  }

  async function removeFile(item) {
    var status = el("publishStatus");
    if (!confirm("Remove " + item.name + "? The file goes out of GitHub and the link goes out of the text.")) {
      return;
    }
    showStatus(status, "info", "Removing " + item.name + "...");
    try {
      await callWorker("/delete-file", { path: "src/assets/uploads/" + item.name });
      body.value = cut(body.value, item.url);
      body.dispatchEvent(new Event("input"));
      lastText = null;
      render();
      showStatus(status, "ok", "Removed " + item.name + ". Press Publish to save the text.");
    } catch (error) {
      handleAuthError(error);
      showStatus(status, "err", "Could not remove the file: " + errorText(error));
    }
  }

  body.addEventListener("input", render);
  body.addEventListener("change", render);
  // The editor also fills the text itself: Edit, New tutorial, form reset.
  setInterval(render, 700);
  render();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initFiles);
} else {
  initFiles();
}
