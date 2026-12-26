// Adds heading anchors, an on-page contents list and Copy buttons.
(function () {
  var article = document.querySelector(".prose");
  if (!article) return;

  function slug(text) {
    return String(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "");
  }

  var seen = {};
  var items = [];
  var headings = article.querySelectorAll("h2, h3, h4, h5, h6");
  Array.prototype.forEach.call(headings, function (heading) {
    var id = heading.id || slug(heading.textContent) || "section";
    if (heading.id) {
      seen[id] = 1;
    } else {
      if (seen[id]) {
        seen[id] += 1;
        id = id + "-" + seen[id];
      } else {
        seen[id] = 1;
      }
      heading.id = id;
    }
    items.push({ id: heading.id, text: heading.textContent, level: Number(heading.tagName.slice(1)) });
  });

  var toc = document.getElementById("toc");
  if (toc && items.length > 1) {
    var list = toc.querySelector("ul");
    items.forEach(function (item) {
      var li = document.createElement("li");
      li.className = "toc-" + item.level;
      var link = document.createElement("a");
      link.href = "#" + item.id;
      link.textContent = item.text;
      li.appendChild(link);
      list.appendChild(li);
    });
    toc.hidden = false;
    toc.classList.add("is-visible");

    // The Contents button for phones. It opens and closes the list.
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "toc-toggle";
    toggle.id = "tocToggle";
    toggle.setAttribute("aria-controls", "toc");
    toggle.setAttribute("aria-expanded", "false");
    toggle.textContent = "Contents";
    toc.parentNode.insertBefore(toggle, toc);

    function setOpen(open) {
      toc.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    }

    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });

    Array.prototype.forEach.call(list.querySelectorAll("a"), function (link) {
      link.addEventListener("click", function () {
        if (window.matchMedia("(max-width: 1023px)").matches) setOpen(false);
      });
    });

    if ("IntersectionObserver" in window) {
      var links = {};
      Array.prototype.forEach.call(list.querySelectorAll("a"), function (link) {
        links[link.getAttribute("href").slice(1)] = link;
      });
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          Object.keys(links).forEach(function (id) {
            links[id].classList.toggle("is-active", id === entry.target.id);
          });
        });
      }, { rootMargin: "-96px 0px -65% 0px" });
      Array.prototype.forEach.call(headings, function (heading) {
        observer.observe(heading);
      });
    }
  }

  // Copy button on each code block.
  Array.prototype.forEach.call(article.querySelectorAll("pre"), function (pre) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "copy-code";
    button.textContent = "Copy";
    button.addEventListener("click", function () {
      var code = pre.querySelector("code") || pre;
      var write = navigator.clipboard ? navigator.clipboard.writeText(code.innerText) : Promise.reject();
      write.then(function () {
        button.textContent = "Copied";
        setTimeout(function () { button.textContent = "Copy"; }, 1500);
      }).catch(function () {
        button.textContent = "Select the code";
      });
    });
    pre.appendChild(button);
  });
})();
