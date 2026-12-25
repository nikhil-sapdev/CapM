// The tutorial editor. It writes one Markdown file in src/tutorials/.
import {
  SITE,
  el,
  showView,
  showStatus,
  showStatusNodes,
  clearStatus,
  link,
  slugify,
  callWorker,
  errorText,
  handleAuthError,
} from "./admin-lib.js";

function yamlText(value) { return JSON.stringify(String(value)); }

// Reads the form fields and makes the Markdown text of a post.
function buildMarkdown(fields) {
  var lines = ["---", "title: " + yamlText(fields.title), "date: " + fields.date];
  if (fields.description) lines.push("description: " + yamlText(fields.description));
  if (fields.topics.length) {
    lines.push("topics: [" + fields.topics.map(yamlText).join(", ") + "]");
  }
  lines.push("---", "");
  lines.push(fields.body.trim());
  lines.push("");
  return lines.join("\n");
}

// Reads an existing post back into the form fields.
export function parsePost(text) {
  var out = { title: "", date: "", description: "", topics: [], body: String(text || "") };
  var match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(out.body);
  if (!match) return out;
  out.body = out.body.slice(match[0].length);
  match[1].split(/\r?\n/).forEach(function (line) {
    var field = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (!field) return;
    var value = field[2].trim();
    if (value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
      try {
        value = JSON.parse(value);
      } catch (error) {
        value = value.slice(1, -1);
      }
    }
    if (field[1] === "title") out.title = value;
    else if (field[1] === "date") out.date = String(value).slice(0, 10);
    else if (field[1] === "description") out.description = value;
    else if (field[1] === "topics") {
      out.topics = String(value)
        .replace(/^\[|\]$/g, "")
        .split(",")
        .map(function (item) { return item.trim().replace(/^"|"$/g, ""); })
        .filter(function (item) { return item !== ""; });
    }
  });
  return out;
}

export function initEditor(options) {
  var opts = options || {};
  var onChanged = typeof opts.onChanged === "function" ? opts.onChanged : function () {};

  var slugEdited = false;
  var editingSlug = "";
  var wireDone = false;

  function updateSlugHint() {
    var slug = editingSlug || slugify(el("postSlug").value) || slugify(el("postTitle").value);
    el("slugHint").textContent = slug
      ? "Live at " + SITE + "/tutorials/" + slug + "/"
      : "The page address comes from the title. You can change it.";
  }

  function renderPreview() {
    var pane = el("previewPane");
    var title = el("postTitle").value.trim() || "Untitled tutorial";
    var body = el("postBody").value;
    var heading = document.createElement("h1");
    heading.textContent = title;
    pane.replaceChildren(heading);
    if (window.marked && typeof window.marked.parse === "function") {
      var content = document.createElement("div");
      content.innerHTML = window.marked.parse(body);
      pane.appendChild(content);
    } else {
      var note = document.createElement("p");
      note.className = "small";
      note.textContent = "The preview script did not load. Your Markdown is still saved as written.";
      var pre = document.createElement("pre");
      pre.textContent = body;
      pane.appendChild(note);
      pane.appendChild(pre);
    }
  }

  var previewTimer = null;
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 250);
  }

  function showPane(name) {
    var write = name === "write";
    el("writePane").hidden = !write;
    el("previewPane").hidden = write;
    el("writeTab").setAttribute("aria-selected", String(write));
    el("previewTab").setAttribute("aria-selected", String(!write));
    if (!write) renderPreview();
  }

  function insertAtCursor(text) {
    var body = el("postBody");
    var start = body.selectionStart == null ? body.value.length : body.selectionStart;
    var end = body.selectionEnd == null ? start : body.selectionEnd;
    var before = body.value.slice(0, start);
    var after = body.value.slice(end);
    var lead = before && !/\n$/.test(before) ? "\n\n" : "";
    body.value = before + lead + text + "\n\n" + after;
    var caret = before.length + lead.length + text.length + 2;
    body.selectionStart = body.selectionEnd = caret;
    body.focus();
    schedulePreview();
  }

  function bytesToBase64(bytes) {
    var out = "";
    var step = 0x8000;
    for (var i = 0; i < bytes.length; i += step) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(out);
  }

  async function sendImage(file) {
    var status = el("publishStatus");
    if (!file.type || file.type.indexOf("image/") !== 0) {
      return showStatus(status, "err", "That file is not an image.");
    }
    if (file.size > 5 * 1024 * 1024) {
      return showStatus(status, "err", "The image is larger than 5 MB. Please shrink it first.");
    }
    var match = /\.(png|jpe?g|gif|webp|svg)$/i.exec(file.name || "");
    var extension = match ? match[0].toLowerCase() : ".png";
    var base = slugify(String(file.name || "image").replace(/\.[^.]+$/, "")) || "image";
    showStatus(status, "info", "Uploading " + base + extension + "...");
    try {
      var bytes = new Uint8Array(await file.arrayBuffer());
      var uploaded = await callWorker("/upload", { name: base + extension, data: bytesToBase64(bytes) });
      insertAtCursor("![" + base.replace(/-/g, " ") + "](" + uploaded.url + ")");
      showStatus(status, "ok", "Image uploaded. It appears after the site rebuilds.");
    } catch (error) {
      handleAuthError(error);
      showStatus(status, "err", "Upload failed: " + errorText(error));
    }
  }

  function mode(isEdit) {
    el("formTitle").textContent = isEdit ? "Edit tutorial" : "New tutorial";
    el("formLead").textContent = isEdit
      ? "Change the fields, check the preview, then save. The page address stays the same."
      : "Fill the fields, check the preview, then publish.";
    el("publishButton").textContent = isEdit ? "Save changes" : "Publish";
    el("postSlug").readOnly = isEdit;
    el("deleteHint").hidden = !isEdit;
  }

  function startEditing(post) {
    var fields = parsePost(post.content);
    editingSlug = post.slug;
    slugEdited = true;
    el("postTitle").value = fields.title || post.title || post.slug;
    el("postSlug").value = post.slug;
    el("postDate").value = fields.date || post.date || new Date().toISOString().slice(0, 10);
    el("postDescription").value = fields.description || "";
    el("postTopics").value = (fields.topics || []).join(", ");
    el("postBody").value = fields.body.trim();
    mode(true);
    updateSlugHint();
    renderPreview();
    clearStatus(el("publishStatus"));
    onChanged(editingSlug);
    el("postForm").scrollIntoView({ behavior: "smooth", block: "start" });
    el("postTitle").focus();
  }

  function resetForm() {
    editingSlug = "";
    slugEdited = false;
    el("postForm").reset();
    el("postDate").value = new Date().toISOString().slice(0, 10);
    mode(false);
    updateSlugHint();
    renderPreview();
    clearStatus(el("publishStatus"));
    onChanged("");
  }

  function show(login) {
    el("userLabel").textContent = login ? "@" + login : "";
    showView("editor");
    if (!el("postDate").value) el("postDate").value = new Date().toISOString().slice(0, 10);
    updateSlugHint();
    renderPreview();
    onChanged(editingSlug);
  }

  function wire() {
    if (wireDone) return;
    wireDone = true;

    el("postTitle").addEventListener("input", function () {
      if (!slugEdited) el("postSlug").value = slugify(el("postTitle").value);
      updateSlugHint();
      schedulePreview();
    });

    el("postSlug").addEventListener("input", function () {
      if (editingSlug) return;
      slugEdited = el("postSlug").value.trim() !== "";
      updateSlugHint();
    });

    el("postBody").addEventListener("input", schedulePreview);
    el("writeTab").addEventListener("click", function () { showPane("write"); });
    el("previewTab").addEventListener("click", function () { showPane("preview"); });

    el("imageButton").addEventListener("click", function () { el("imageInput").click(); });

    el("imageInput").addEventListener("change", function () {
      var files = Array.prototype.slice.call(el("imageInput").files || []);
      el("imageInput").value = "";
      files.forEach(sendImage);
    });

    var dropZone = el("dropZone");
    ["dragenter", "dragover"].forEach(function (name) {
      dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        dropZone.classList.add("over");
      });
    });
    ["dragleave", "drop"].forEach(function (name) {
      dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        dropZone.classList.remove("over");
      });
    });
    dropZone.addEventListener("drop", function (event) {
      var files = Array.prototype.slice.call(event.dataTransfer.files || []);
      files.forEach(sendImage);
    });
    el("postBody").addEventListener("paste", function (event) {
      var items = Array.prototype.slice.call((event.clipboardData || {}).items || []);
      items.forEach(function (item) {
        if (item.kind !== "file") return;
        var file = item.getAsFile();
        if (file && file.type.indexOf("image/") === 0) {
          event.preventDefault();
          sendImage(file);
        }
      });
    });

    el("postForm").addEventListener("submit", async function (event) {
      event.preventDefault();
      var status = el("publishStatus");
      var button = el("publishButton");
      var title = el("postTitle").value.trim();
      var isEdit = editingSlug !== "";
      var slug = editingSlug || slugify(el("postSlug").value) || slugify(title);
      var date = el("postDate").value;
      var description = el("postDescription").value.trim();
      var body = el("postBody").value.trim();

      if (!title) return showStatus(status, "err", "Add a title.");
      if (!slug) return showStatus(status, "err", "Add a title or a page address.");
      if (!date) return showStatus(status, "err", "Pick a date.");
      if (!body) return showStatus(status, "err", "Write the body.");

      var topics = el("postTopics").value
        .split(",")
        .map(function (item) { return item.trim(); })
        .filter(function (item) { return item !== ""; });

      var content = buildMarkdown({
        title: title, date: date, description: description, topics: topics, body: body
      });

      button.disabled = true;
      showStatus(status, "info", isEdit ? "Saving..." : "Publishing...");
      try {
        var result = await callWorker("/publish", {
          slug: slug,
          content: content,
          message: (isEdit ? "Update tutorial: " : "Add tutorial: ") + title,
          overwrite: isEdit
        });

        if (result.status === "exists") {
          if (!confirm("A tutorial already uses " + slug + ". Replace it?")) {
            showStatus(status, "info", "Nothing published.");
            return;
          }
          result = await callWorker("/publish", {
            slug: slug,
            content: content,
            message: "Update tutorial: " + title,
            overwrite: true
          });
        }

        editingSlug = slug;
        mode(true);
        updateSlugHint();

        var live = SITE + "/tutorials/" + slug + "/";
        var parts = [
          document.createTextNode("Saved. GitHub Pages rebuilds in about a minute. "),
          link(live, "Open the page")
        ];
        if (result.commitUrl) {
          parts.push(document.createTextNode(" · "));
          parts.push(link(result.commitUrl, "See the commit"));
        }
        showStatusNodes(status, "ok", parts);
        onChanged(slug);
      } catch (error) {
        handleAuthError(error);
        showStatus(status, "err", "Save failed: " + errorText(error));
      } finally {
        button.disabled = false;
      }
    });

    el("newButton").addEventListener("click", function () {
      if (!confirm("Start a new tutorial? Text that is not published is lost.")) return;
      resetForm();
      el("postTitle").focus();
    });
  }

  return {
    wire: wire,
    show: show,
    startEditing: startEditing,
    resetForm: resetForm,
    editingSlug: function () { return editingSlug; },
  };
}
