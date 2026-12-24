import { adminConfig } from "./admin-config.js";

      var SITE = "https://nikhil-sapdev.github.io/CapM";
      var SESSION_KEY = "capm-admin-session";
      var slugEdited = false;
      var workerBase = String((adminConfig && adminConfig.workerUrl) || "").replace(/\/+$/, "");
      var currentLogin = "";

      function el(id) { return document.getElementById(id); }

      function showStatus(node, kind, message) {
        node.className = "status show " + kind;
        node.textContent = message;
      }

      function showStatusNodes(node, kind, nodes) {
        node.className = "status show " + kind;
        node.replaceChildren.apply(node, nodes);
      }

      function clearStatus(node) {
        node.className = "status";
        node.textContent = "";
      }

      function link(href, text) {
        var a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = text;
        return a;
      }

      function slugify(value) {
        return String(value || "")
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 80);
      }

      function configured() {
        return workerBase !== "" && workerBase !== "https://capm-admin.your-name.workers.dev";
      }

      function showView(name) {
        el("configView").hidden = name !== "config";
        el("loginView").hidden = name !== "login";
        el("editorView").hidden = name !== "editor";
        el("signOutButton").hidden = name !== "editor";
      }

      function sessionToken() {
        try {
          return localStorage.getItem(SESSION_KEY) || "";
        } catch (error) {
          return "";
        }
      }

      function setSession(token) {
        try {
          if (token) localStorage.setItem(SESSION_KEY, token);
          else localStorage.removeItem(SESSION_KEY);
        } catch (error) {
          // private mode: the session lasts until the tab closes
        }
      }

      function gotoLogin() {
        var back = location.origin + location.pathname;
        location.href = workerBase + "/login?return=" + encodeURIComponent(back);
      }

      function loginMessages() {
        return {
          "github-cancelled": "GitHub sign-in was cancelled.",
          "not-allowed": "This GitHub account is not an author for this site.",
          "github-token": "GitHub did not give a token. Try again.",
          "github-user": "GitHub did not say who you are. Try again.",
          "github": "GitHub sign-in failed. Try again.",
        };
      }

      async function callWorker(path, payload, method) {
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

      function errorText(error) {
        if (error && error.status === 401) return "Your sign-in ended. Sign in again.";
        return (error && error.message) || "Something went wrong.";
      }

      function handleAuthError(error) {
        if (error && error.status === 401) {
          setSession("");
          showView("login");
          showStatus(el("loginStatus"), "err", "Your sign-in ended. Sign in again.");
        }
      }

      /* ---- editor ---- */

      function updateSlugHint() {
        var slug = slugify(el("postSlug").value) || slugify(el("postTitle").value);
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

      function yamlText(value) { return JSON.stringify(String(value)); }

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

      /* ---- start ---- */

      function startEditor(login) {
        currentLogin = login || currentLogin;
        el("userLabel").textContent = currentLogin ? "@" + currentLogin : "";
        showView("editor");
        if (!el("postDate").value) el("postDate").value = new Date().toISOString().slice(0, 10);
        updateSlugHint();
        renderPreview();
      }

      function wireEditor() {
        el("postTitle").addEventListener("input", function () {
          if (!slugEdited) el("postSlug").value = slugify(el("postTitle").value);
          updateSlugHint();
          schedulePreview();
        });

        el("postSlug").addEventListener("input", function () {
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
          var slug = slugify(el("postSlug").value) || slugify(title);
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
          showStatus(status, "info", "Publishing...");
          try {
            var result = await callWorker("/publish", {
              slug: slug,
              content: content,
              message: "Add tutorial: " + title,
              overwrite: false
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

            var live = SITE + "/tutorials/" + slug + "/";
            var parts = [
              document.createTextNode("Published. GitHub Pages rebuilds in about a minute. "),
              link(live, "Open the page")
            ];
            if (result.commitUrl) {
              parts.push(document.createTextNode(" · "));
              parts.push(link(result.commitUrl, "See the commit"));
            }
            showStatusNodes(status, "ok", parts);
          } catch (error) {
            handleAuthError(error);
            showStatus(status, "err", "Publish failed: " + errorText(error));
          } finally {
            button.disabled = false;
          }
        });

        el("newButton").addEventListener("click", function () {
          if (!confirm("Clear the form? Unpublished text is lost.")) return;
          el("postForm").reset();
          slugEdited = false;
          el("postDate").value = new Date().toISOString().slice(0, 10);
          updateSlugHint();
          renderPreview();
          clearStatus(el("publishStatus"));
          el("postTitle").focus();
        });
      }

      async function boot() {
        el("postDate").value = new Date().toISOString().slice(0, 10);
        if (!configured()) {
          showView("config");
          return;
        }

        wireEditor();

        el("signOutButton").addEventListener("click", function () {
          setSession("");
          currentLogin = "";
          el("userLabel").textContent = "";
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
            startEditor(login);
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
            startEditor(me.login);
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
