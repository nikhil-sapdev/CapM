// The publish dialog. It moves the page fields into a modal before the save,
// as the Medium editor does. The form submit runs only after a yes.
import { el } from "./admin-lib.js";

export function initPublishDialog() {
  var form = el("postForm");
  if (!form || el("publishDialog")) return;

  var dialog = document.createElement("dialog");
  dialog.id = "publishDialog";
  dialog.className = "dialog";
  dialog.innerHTML =
    '<h2 id="dialogTitle">Publish tutorial</h2>' +
    '<p class="small">This saves one Markdown file to GitHub. The page goes live in about a minute.</p>' +
    '<div class="dialog-fields"></div>' +
    '<div class="dialog-foot">' +
    '<button class="ghost" id="dialogCancel" type="button">Cancel</button>' +
    '<button class="primary" id="dialogConfirm" type="button">Publish</button>' +
    "</div>";
  form.appendChild(dialog);

  var holder = dialog.querySelector(".dialog-fields");

  function move(id, text) {
    var field = el(id);
    if (!field) return;
    var label = document.createElement("label");
    label.setAttribute("for", id);
    label.textContent = text;
    holder.appendChild(label);
    holder.appendChild(field);
    if (id === "postSlug") {
      holder.appendChild(el("slugHint"));
      holder.appendChild(el("deleteHint"));
    }
    if (id === "postTopics") {
      var hint = document.createElement("p");
      hint.className = "small";
      hint.textContent = "Separate topics with commas. Topics show under the title on the tutorial list.";
      holder.appendChild(hint);
    }
  }

  move("postSlug", "Page address");
  move("postDate", "Date");
  move("postTopics", "Topics");
  move("postDescription", "Description");

  var title = el("dialogTitle");
  var confirmButton = el("dialogConfirm");

  function open() {
    var publishText = el("publishButton").textContent;
    title.textContent = publishText === "Publish" ? "Publish tutorial" : "Save changes";
    confirmButton.textContent = publishText;
    dialog.showModal();
  }

  el("dialogCancel").addEventListener("click", function () { dialog.close(); });

  confirmButton.addEventListener("click", function () {
    dialog.close();
    form.dataset.confirmed = "yes";
    form.requestSubmit();
  });

  dialog.addEventListener("click", function (event) {
    if (event.target === dialog) dialog.close();
  });

  // Enter in a text field must not save. It only moves to the next field.
  dialog.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && event.target.tagName === "INPUT") {
      event.preventDefault();
    }
  });

  // The first submit opens the dialog. The second one, after the yes, saves.
  form.addEventListener("submit", function (event) {
    if (form.dataset.confirmed === "yes") {
      delete form.dataset.confirmed;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    open();
  }, true);
}
