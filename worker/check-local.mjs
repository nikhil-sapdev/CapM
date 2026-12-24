// Temporary local check. Run: node worker/check-local.mjs
import worker from "./index.js";

const env = {
  GITHUB_CLIENT_ID: "client-123",
  GITHUB_CLIENT_SECRET: "secret-123",
  GITHUB_TOKEN: "ghp_fake",
  SESSION_SECRET: "session-secret",
  ALLOWED_GITHUB_LOGINS: "nikhil-sapdev",
  ALLOWED_ORIGINS: "https://nikhil-sapdev.github.io,http://localhost:8080",
};

const files = new Map();
let githubUser = "nikhil-sapdev";
let failNextPut = false;

globalThis.fetch = async (url, options = {}) => {
  const u = String(url);
  const method = (options.method || "GET").toUpperCase();
  const reply = (status, body) =>
    new Response(body == null ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  if (u === "https://github.com/login/oauth/access_token") {
    const sent = JSON.parse(options.body);
    if (sent.client_secret !== "secret-123" || sent.code !== "good-code") return reply(200, {});
    return reply(200, { access_token: "user-token" });
  }
  if (u === "https://api.github.com/user") return reply(200, { login: githubUser });

  const match = /^https:\/\/api\.github\.com\/repos\/nikhil-sapdev\/CapM\/contents\/(.+?)(\?ref=main)?$/.exec(u);
  if (match) {
    const path = decodeURIComponent(match[1]);
    if (method === "GET") {
      const file = files.get(path);
      return file ? reply(200, { sha: file.sha }) : reply(404, { message: "Not Found" });
    }
    if (method === "PUT") {
      if (failNextPut) {
        failNextPut = false;
        return reply(422, { message: "Invalid request" });
      }
      const sent = JSON.parse(options.body);
      if (!sent.content) return reply(422, { message: "content missing" });
      if (files.has(path) && !sent.sha) return reply(409, { message: "sha missing" });
      const sha = "sha-" + (files.size + 1);
      files.set(path, { sha, content: sent.content, message: sent.message });
      return reply(201, { commit: { html_url: "https://github.com/nikhil-sapdev/CapM/commit/" + sha } });
    }
  }
  return reply(500, { message: "unexpected stub call " + u });
};

const workerUrl = "https://capm-admin.example.workers.dev";
const siteOrigin = "https://nikhil-sapdev.github.io";
const results = [];
function check(name, pass, info) {
  results.push({ name, pass, info: info === undefined ? "" : String(info).slice(0, 200) });
}

async function call(path, init = {}) {
  const request = new Request(workerUrl + path, {
    headers: { origin: siteOrigin, ...(init.headers || {}) },
    ...init,
  });
  const response = await worker.fetch(request, env);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (error) {
    body = text;
  }
  return { status: response.status, headers: response.headers, body };
}

let r = await call("/me");
check("me without token is 401", r.status === 401, r.body.error);
r = await call("/publish", { method: "POST", body: JSON.stringify({ slug: "x", content: "y", message: "m" }) });
check("publish without token is 401", r.status === 401, r.body.error);

r = await call("/publish", { method: "OPTIONS" });
check("preflight is 204 with CORS", r.status === 204 && r.headers.get("access-control-allow-origin") === siteOrigin);

r = await call("/login?return=" + encodeURIComponent(siteOrigin + "/CapM/admin/"));
const location = r.headers.get("location") || "";
check("login redirects to GitHub with client id", r.status === 302 && location.includes("github.com/login/oauth/authorize") && location.includes("client-123"), location);
check("login asks for no repo scope", !/scope=/.test(location), location);

r = await call("/login?return=" + encodeURIComponent("https://evil.example/steal"));
check("login blocks a foreign return address", r.status === 400, r.body.error);

r = await call("/callback?code=good-code&state=" + encodeURIComponent("https://nikhil-sapdev.github.io" + "/CapM/admin/"));
const back = r.headers.get("location") || "";
check("callback returns to the page", r.status === 302 && back.startsWith(siteOrigin + "/CapM/admin/"), back);
const ticket = new URLSearchParams(back.split("#")[1] || "").get("session");
check("callback gives a session ticket", Boolean(ticket) && !ticket.includes("user-token"));
check("callback does not leak the user token", !back.includes("user-token"));

r = await call("/me", { headers: { authorization: "Bearer " + ticket } });
check("me returns the login", r.status === 200 && r.body.login === "nikhil-sapdev", JSON.stringify(r.body));

r = await call("/me", { headers: { authorization: "Bearer " + ticket.slice(0, -3) + "AAA" } });
check("a changed ticket is refused", r.status === 401, r.body.error);

const content = "---\ntitle: \"Test\"\ndate: 2026-12-24\n---\n\nHello.";
r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "test-post", content, message: "Add tutorial: Test" }),
});
check("publish creates the file", r.status === 200 && r.body.status === "published" && r.body.path === "src/tutorials/test-post.md", JSON.stringify(r.body));
check("publish returns a commit link", String(r.body.commitUrl || "").includes("/commit/"));
const saved = files.get("src/tutorials/test-post.md");
check("the file text is base64 of the content", saved && Buffer.from(saved.content, "base64").toString("utf8") === content);

r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "test-post", content, message: "Add tutorial: Test" }),
});
check("a used address reports exists", r.status === 200 && r.body.status === "exists");

r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "test-post", content: content + "\nMore.", message: "Update tutorial: Test", overwrite: true }),
});
check("overwrite publishes again", r.status === 200 && r.body.status === "published", JSON.stringify(r.body));

r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "../evil", content, message: "x" }),
});
check("a bad page address is refused", r.status === 400, r.body.error);

const png = Buffer.from("fake-image-bytes").toString("base64");
r = await call("/upload", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ name: "diagram.png", data: png }),
});
check("upload writes the image", r.status === 200 && r.body.url === "/CapM/assets/uploads/diagram.png", JSON.stringify(r.body));
r = await call("/upload", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ name: "diagram.png", data: png }),
});
check("a second image keeps both", r.status === 200 && /diagram-\d+\.png$/.test(r.body.url), JSON.stringify(r.body));
r = await call("/upload", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ name: "notes.txt", data: png }),
});
check("a non-image name is refused", r.status === 400, r.body.error);

const big = "x".repeat(199000);
r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "big-post", content: big, message: "Add tutorial: Big" }),
});
check("a long post is published", r.status === 200 && r.body.status === "published", r.body.error);

githubUser = "stranger";
r = await call("/callback?code=good-code&state=" + encodeURIComponent(siteOrigin + "/CapM/admin/"));
check("a stranger is sent back with an error", r.status === 302 && String(r.headers.get("location")).includes("error=not-allowed"), r.headers.get("location"));
githubUser = "nikhil-sapdev";

const foreign = await worker.fetch(new Request(workerUrl + "/me", { headers: { origin: "https://evil.example" } }), env);
check("a foreign origin gets no allow header for itself", foreign.headers.get("access-control-allow-origin") !== "https://evil.example");

const closed = await worker.fetch(
  new Request(workerUrl + "/me", { headers: { authorization: "Bearer " + ticket } }),
  { ...env, ALLOWED_GITHUB_LOGINS: "" }
);
check("an empty author list blocks everything", closed.status === 500, closed.status);

failNextPut = true;
r = await call("/publish", {
  method: "POST",
  headers: { authorization: "Bearer " + ticket },
  body: JSON.stringify({ slug: "will-fail", content, message: "Add tutorial: Fail" }),
});
check("a GitHub error gives a clean message", r.status === 502 && /GitHub refused/.test(r.body.error), JSON.stringify(r.body));

for (const item of results) console.log((item.pass ? "PASS " : "FAIL ") + item.name + (item.pass ? "" : "  -> " + item.info));
const failed = results.filter((item) => !item.pass);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " passed");
process.exit(failed.length === 0 ? 0 : 1);
