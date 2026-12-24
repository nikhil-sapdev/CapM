// Shows "Dashboard" on the header button when a session ticket is still valid.
(function () {
  var link = document.getElementById("accountLink");
  if (!link) return;

  var token = "";
  try {
    token = localStorage.getItem("capm-admin-session") || "";
  } catch (error) {
    return;
  }
  if (!token) return;

  try {
    var payload = String(token.split(".")[0] || "").replace(/-/g, "+").replace(/_/g, "/");
    while (payload.length % 4) payload += "=";
    var session = JSON.parse(atob(payload));
    if (session && session.exp && session.exp > Math.floor(Date.now() / 1000)) {
      link.textContent = "Dashboard";
      link.title = "Open the tutorial editor";
    }
  } catch (error) {
    // Not a ticket we can read. Keep "Sign in".
  }
})();
