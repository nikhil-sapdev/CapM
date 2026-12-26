// Clap button for a tutorial. No sign-in. The count lives in the Worker.
(function () {
  var bar = document.querySelector("[data-clap]");
  if (!bar) return;

  var slug = bar.getAttribute("data-clap") || "";
  var endpoint = String(bar.getAttribute("data-endpoint") || "").replace(/\/+$/, "");
  var button = bar.querySelector(".clap-button");
  var countNode = bar.querySelector(".clap-count");
  if (!slug || !endpoint || !button || !countNode) return;

  var MAX = 50;
  var READER_KEY = "capm-reader";
  var MINE_KEY = "capm-claps-" + slug;

  function read(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch (error) {
      return "";
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      // Private mode: the number still works, but it is not kept.
    }
  }

  function readerId() {
    var id = read(READER_KEY);
    if (/^[a-z0-9]{16,64}$/.test(id)) return id;
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = Array.prototype.map
      .call(bytes, function (byte) {
        return byte.toString(16).padStart(2, "0");
      })
      .join("");
    save(READER_KEY, id);
    return id;
  }

  var mine = parseInt(read(MINE_KEY), 10) || 0;
  var total = null;
  var pending = 0;
  var sending = false;
  var timer = 0;

  function paint() {
    var shown = (total || 0) + pending;
    countNode.textContent = total === null && pending === 0 ? "Clap" : shown + (shown === 1 ? " clap" : " claps");
    button.disabled = mine + pending >= MAX;
    button.setAttribute(
      "aria-label",
      "Clap for this tutorial" + (total === null ? "" : ". " + shown + " claps so far.")
    );
  }

  function flush() {
    timer = 0;
    if (sending || pending === 0) return;
    sending = true;
    var count = pending;

    fetch(endpoint + "/clap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: slug, reader: readerId(), count: count }),
    })
      .then(function (response) {
        if (!response.ok) throw new Error("The server said " + response.status + ".");
        return response.json();
      })
      .then(function (data) {
        sending = false;
        total = Number(data.total) || 0;
        mine = Number(data.mine) || mine + count;
        pending = Math.max(0, pending - count);
        save(MINE_KEY, String(mine));
        paint();
        if (pending > 0) schedule();
      })
      .catch(function (error) {
        sending = false;
        pending = Math.max(0, pending - count);
        paint();
        if (window.console) console.warn("Clap not saved:", error);
      });
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, 600);
  }

  button.addEventListener("click", function () {
    if (mine + pending >= MAX) return;
    pending += 1;
    paint();
    schedule();
  });

  paint();

  fetch(endpoint + "/claps?slug=" + encodeURIComponent(slug))
    .then(function (response) {
      if (!response.ok) throw new Error("The server said " + response.status + ".");
      return response.json();
    })
    .then(function (data) {
      if (typeof data.total !== "number") return;
      total = data.total;
      paint();
    })
    .catch(function (error) {
      if (window.console) console.warn("Clap count not loaded:", error);
    });
})();
