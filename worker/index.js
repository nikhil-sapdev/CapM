// Cloudflare Worker for the CapM tutorial admin.
//
// It does five jobs:
//   1. GitHub sign-in. The page sends you to /login, GitHub confirms who you are.
//   2. A short signed session ticket for the browser. It is not a GitHub token.
//   3. List, publish, change or delete a tutorial, and upload an image.
//   4. Count reader claps. No sign-in. The numbers live in a D1 database.
//   5. The GitHub token stays here as a secret.

const OWNER = "nikhil-sapdev";
const REPO = "CapM";
const BRANCH = "main";
const SITE_PREFIX = "/CapM";
const SESSION_DAYS = 7;
const MAX_CONTENT_CHARS = 200000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const MAX_CLAPS_PER_READER = 50;
const READER_RE = /^[a-z0-9]{16,64}$/;

const enc = new TextEncoder();
const dec = new TextDecoder();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/* ---- small helpers ---- */

function toBase64Url(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < view.length; i++) text += String.fromCharCode(view[i]);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function toBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = "";
  const step = 0x8000;
  for (let i = 0; i < view.length; i += step) {
    text += String.fromCharCode.apply(null, view.subarray(i, i + step));
  }
  return btoa(text);
}

function fromBase64Url(text) {
  const raw = atob(String(text).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function list(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

function siteOrigins(env) {
  return list(env.ALLOWED_ORIGINS).map((item) => item.replace(/\/+$/, ""));
}

// A browser sends an Origin header. Refuse a page on another site.
// This does not stop a script, but it stops a copy of the page on a bad site.
function checkSiteOrigin(request, env) {
  const origin = request.headers.get("origin") || "";
  if (!origin) return;
  const allowed = siteOrigins(env);
  if (allowed.includes("*") || allowed.includes(origin.replace(/\/+$/, ""))) return;
  throw new HttpError(403, "This site is not allowed to send claps.");
}

function corsHeaders(request, env) {
  const origin = request.headers.get("origin") || "";
  const allowed = siteOrigins(env);
  const allowAll = allowed.includes("*");
  return {
    "access-control-allow-origin": allowAll ? origin || "*" : allowed.includes(origin) ? origin : allowed[0] || "",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

function jsonResponse(request, env, body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: {
      ...corsHeaders(request, env),
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "The request is too large.");
  try {
    return JSON.parse(text || "{}");
  } catch (error) {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

/* ---- session tickets ---- */

async function hmacKey(secret) {
  if (!secret) throw new HttpError(500, "SESSION_SECRET is not set on the Worker.");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

async function makeSession(env, login) {
  const payload = { login, exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60 };
  const body = toBase64Url(enc.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(env.SESSION_SECRET), enc.encode(body));
  return body + "." + toBase64Url(signature);
}

async function readSession(env, token) {
  if (!token || !env.SESSION_SECRET) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(env.SESSION_SECRET),
    fromBase64Url(parts[1]),
    enc.encode(parts[0])
  );
  if (!valid) return null;
  let payload = null;
  try {
    payload = JSON.parse(dec.decode(fromBase64Url(parts[0])));
  } catch (error) {
    return null;
  }
  if (!payload || typeof payload.login !== "string") return null;
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

function isAuthor(env, login) {
  const allowed = list(env.ALLOWED_GITHUB_LOGINS).map((item) => item.toLowerCase());
  if (allowed.length === 0) return false;
  return allowed.includes(String(login || "").toLowerCase());
}

async function requireAuthor(request, env) {
  const header = request.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in first.");
  const session = await readSession(env, token);
  if (!session) throw new HttpError(401, "Your sign-in expired. Sign in again.");
  if (list(env.ALLOWED_GITHUB_LOGINS).length === 0) {
    throw new HttpError(500, "ALLOWED_GITHUB_LOGINS is empty on the Worker. Add your GitHub name.");
  }
  if (!isAuthor(env, session.login)) {
    throw new HttpError(403, "This GitHub account is not an author for this site.");
  }
  return session;
}

/* ---- GitHub ---- */

async function github(env, pathname, options) {
  options = options || {};
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + env.GITHUB_TOKEN,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "capm-admin",
  };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch("https://api.github.com" + pathname, {
    method: options.method || "GET",
    headers,
    body: options.body,
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    let message = response.status + " " + response.statusText;
    try {
      const body = await response.json();
      if (body && body.message) message = body.message;
    } catch (error) {
      // keep the status text
    }
    console.error("GitHub request failed", pathname, response.status, message);
    throw new HttpError(502, "GitHub refused the request: " + message);
  }
  if (response.status === 204) return null;
  return response.json();
}

function contentsPath(path) {
  return "/repos/" + OWNER + "/" + REPO + "/contents/" + path;
}

async function fileSha(env, path) {
  const file = await github(env, contentsPath(path) + "?ref=" + BRANCH);
  return file && file.sha ? file.sha : null;
}

async function writeFile(env, path, message, base64Content, sha) {
  const body = { message, branch: BRANCH, content: base64Content };
  if (sha) body.sha = sha;
  return github(env, contentsPath(path), { method: "PUT", body: JSON.stringify(body) });
}

async function deleteFile(env, path, message, sha) {
  const body = { message, branch: BRANCH, sha };
  return github(env, contentsPath(path), { method: "DELETE", body: JSON.stringify(body) });
}

function decodeBase64(text) {
  const raw = atob(String(text || "").replace(/\s+/g, ""));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return dec.decode(bytes);
}

// Reads title and date from the front matter at the top of a post.
function readFrontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ""));
  if (!match) return {};
  const out = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (!field) continue;
    let value = field[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[field[1]] = value;
  }
  return out;
}

function isSlug(value) {
  return /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
}

/* ---- routes ---- */

function redirect(location) {
  return new Response(null, { status: 302, headers: { location } });
}

async function handleLogin(request, env) {
  const url = new URL(request.url);
  const back = url.searchParams.get("return") || "";
  const allowed = list(env.ALLOWED_ORIGINS).map((item) => item.replace(/\/+$/, ""));
  const origin = (() => {
    try {
      return new URL(back).origin;
    } catch (error) {
      return "";
    }
  })();
  if (!origin || !(allowed.includes("*") || allowed.includes(origin))) {
    throw new HttpError(400, "The return address is not allowed. Check ALLOWED_ORIGINS.");
  }
  const redirectUri = url.origin + "/callback";
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID || "");
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("state", back);
  authorize.searchParams.set("allow_signup", "false");
  return redirect(authorize.toString());
}

async function handleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const back = url.searchParams.get("state") || "";
  const fallback = "https://nikhil-sapdev.github.io/CapM/admin/";
  const target = (() => {
    try {
      const parsed = new URL(back);
      const allowed = list(env.ALLOWED_ORIGINS).map((item) => item.replace(/\/+$/, ""));
      if (allowed.includes("*") || allowed.includes(parsed.origin)) return parsed.toString();
    } catch (error) {
      // use the fallback
    }
    return fallback;
  })();

  if (!code) return redirect(target + "#error=github-cancelled");

  let login = "";
  try {
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: url.origin + "/callback",
      }),
    });
    const tokenBody = await tokenResponse.json();
    if (!tokenBody || !tokenBody.access_token) {
      return redirect(target + "#error=github-token");
    }
    const userResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + tokenBody.access_token,
        "User-Agent": "capm-admin",
      },
    });
    if (!userResponse.ok) return redirect(target + "#error=github-user");
    const user = await userResponse.json();
    login = String((user && user.login) || "");
  } catch (error) {
    console.error("GitHub sign-in failed", error);
    return redirect(target + "#error=github");
  }

  if (!login) return redirect(target + "#error=github-user");
  if (!isAuthor(env, login)) return redirect(target + "#error=not-allowed");

  const session = await makeSession(env, login);
  return redirect(target + "#session=" + encodeURIComponent(session) + "&login=" + encodeURIComponent(login));
}

async function handleMe(request, env) {
  const session = await requireAuthor(request, env);
  return jsonResponse(request, env, { login: session.login });
}

async function handlePublish(request, env) {
  await requireAuthor(request, env);
  const data = await readJson(request);
  const slug = String(data.slug || "").trim();
  const content = String(data.content || "");
  const message = String(data.message || "").trim().slice(0, 200);
  const overwrite = data.overwrite === true;

  if (!isSlug(slug)) {
    throw new HttpError(400, "The page address is not valid.");
  }
  if (!content || content.length > MAX_CONTENT_CHARS) {
    throw new HttpError(400, "The post text is empty or too long.");
  }
  if (!message) throw new HttpError(400, "A commit message is required.");

  const path = "src/tutorials/" + slug + ".md";
  const sha = await fileSha(env, path);
  if (sha && !overwrite) return jsonResponse(request, env, { status: "exists", path });

  const result = await writeFile(env, path, message, toBase64(enc.encode(content)), sha);
  return jsonResponse(request, env, {
    status: "published",
    path,
    commitUrl: result && result.commit ? result.commit.html_url : null,
  });
}

async function handlePosts(request, env) {
  await requireAuthor(request, env);
  const listing = await github(env, contentsPath("src/tutorials") + "?ref=" + BRANCH);
  const files = Array.isArray(listing) ? listing.filter((item) => item.type === "file" && /\.md$/i.test(item.name)) : [];

  const posts = await Promise.all(
    files.slice(0, 100).map(async (file) => {
      const path = "src/tutorials/" + file.name;
      const slug = file.name.replace(/\.md$/i, "");
      const data = await github(env, contentsPath(path) + "?ref=" + BRANCH);
      const content = data && typeof data.content === "string" ? decodeBase64(data.content) : "";
      const meta = readFrontMatter(content);
      return { slug, path, title: meta.title || slug, date: meta.date || "", content };
    })
  );
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug));

  return jsonResponse(request, env, { posts });
}

async function handleDelete(request, env) {
  await requireAuthor(request, env);
  const data = await readJson(request);
  const slug = String(data.slug || "").trim();
  if (!isSlug(slug)) throw new HttpError(400, "The page address is not valid.");

  const path = "src/tutorials/" + slug + ".md";
  const sha = await fileSha(env, path);
  if (!sha) throw new HttpError(404, "That tutorial does not exist.");

  const result = await deleteFile(env, path, "Delete tutorial: " + slug, sha);
  return jsonResponse(request, env, {
    status: "deleted",
    path,
    commitUrl: result && result.commit ? result.commit.html_url : null,
  });
}

async function handleUpload(request, env) {
  await requireAuthor(request, env);
  const data = await readJson(request);
  const name = String(data.name || "").trim().toLowerCase();
  const base64 = String(data.data || "");

  if (!/^[a-z0-9][a-z0-9-]{0,60}\.(png|jpg|jpeg|gif|webp|svg)$/.test(name)) {
    throw new HttpError(400, "The image name is not valid.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new HttpError(400, "The image data is not valid.");
  }
  if (Math.floor((base64.length * 3) / 4) > MAX_IMAGE_BYTES) {
    throw new HttpError(400, "The image is larger than 5 MB.");
  }

  const path = "src/assets/uploads/" + name;
  const existing = await fileSha(env, path);
  const finalName = existing ? name.replace(/(\.[a-z]+)$/, "-" + Date.now() + "$1") : name;
  const finalPath = "src/assets/uploads/" + finalName;

  await writeFile(env, finalPath, "Upload image: " + finalName, base64, null);
  return jsonResponse(request, env, {
    status: "uploaded",
    path: finalPath,
    url: SITE_PREFIX + "/assets/uploads/" + finalName,
  });
}

// Lists the uploaded images, so the page can find the ones no post uses.
async function handleUploads(request, env) {
  await requireAuthor(request, env);
  const listing = await github(env, contentsPath("src/assets/uploads") + "?ref=" + BRANCH);
  const files = Array.isArray(listing)
    ? listing.filter((item) => item.type === "file" && /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(item.name))
    : [];
  return jsonResponse(request, env, {
    files: files.map((file) => ({ name: file.name, size: file.size || 0 })),
  });
}

function isUploadPath(value) {
  return /^src\/assets\/uploads\/[a-z0-9][a-z0-9.-]{0,80}\.(png|jpg|jpeg|gif|webp|svg)$/.test(value);
}

// Deletes one uploaded image. The editor uses this for a wrong file.
async function handleDeleteFile(request, env) {
  await requireAuthor(request, env);
  const data = await readJson(request);
  const path = String(data.path || "").trim().toLowerCase();
  if (!isUploadPath(path)) throw new HttpError(400, "That file path is not valid.");

  const sha = await fileSha(env, path);
  if (!sha) throw new HttpError(404, "That file does not exist.");

  const name = path.split("/").pop();
  const result = await deleteFile(env, path, "Delete image: " + name, sha);
  return jsonResponse(request, env, {
    status: "deleted",
    path,
    commitUrl: result && result.commit ? result.commit.html_url : null,
  });
}

/* ---- claps ---- */

function requireDb(env) {
  if (!env.DB) {
    throw new HttpError(503, "Claps are not set up yet. The Worker has no D1 database called DB.");
  }
  return env.DB;
}

function clapSlug(request) {
  const url = new URL(request.url);
  const slug = String(url.searchParams.get("slug") || "").trim();
  if (!isSlug(slug)) throw new HttpError(400, "The page address is not valid.");
  return slug;
}

async function clapTotal(db, slug) {
  const row = await db.prepare("SELECT total FROM clap_totals WHERE slug = ?").bind(slug).first();
  return (row && Number(row.total)) || 0;
}

async function handleClapCount(request, env) {
  const slug = clapSlug(request);
  const db = requireDb(env);
  return jsonResponse(request, env, { slug, total: await clapTotal(db, slug) });
}

async function handleClap(request, env) {
  checkSiteOrigin(request, env);
  const data = await readJson(request);
  const slug = String(data.slug || "").trim();
  const reader = String(data.reader || "").trim().toLowerCase();
  const count = Math.max(1, Math.min(Math.floor(Number(data.count) || 1), MAX_CLAPS_PER_READER));

  if (!isSlug(slug)) throw new HttpError(400, "The page address is not valid.");
  if (!READER_RE.test(reader)) throw new HttpError(400, "The reader id is not valid.");

  const db = requireDb(env);
  const row = await db
    .prepare("SELECT n FROM clap_readers WHERE slug = ? AND reader = ?")
    .bind(slug, reader)
    .first();
  const mine = (row && Number(row.n)) || 0;

  if (mine >= MAX_CLAPS_PER_READER) {
    return jsonResponse(request, env, { slug, total: await clapTotal(db, slug), mine, added: 0 });
  }

  const add = Math.min(count, MAX_CLAPS_PER_READER - mine);
  await db.batch([
    db
      .prepare(
        "INSERT INTO clap_totals (slug, total) VALUES (?, ?) " +
          "ON CONFLICT(slug) DO UPDATE SET total = total + excluded.total"
      )
      .bind(slug, add),
    db
      .prepare(
        "INSERT INTO clap_readers (slug, reader, n) VALUES (?, ?, ?) " +
          "ON CONFLICT(slug, reader) DO UPDATE SET n = n + excluded.n"
      )
      .bind(slug, reader, add),
  ]);

  return jsonResponse(request, env, {
    slug,
    total: await clapTotal(db, slug),
    mine: mine + add,
    added: add,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      if (path === "/login" && request.method === "GET") return await handleLogin(request, env);
      if (path === "/callback" && request.method === "GET") return await handleCallback(request, env);
      if (path === "/me" && request.method === "GET") return await handleMe(request, env);
      if (path === "/publish" && request.method === "POST") return await handlePublish(request, env);
      if (path === "/posts" && request.method === "GET") return await handlePosts(request, env);
      if (path === "/delete" && request.method === "POST") return await handleDelete(request, env);
      if (path === "/upload" && request.method === "POST") return await handleUpload(request, env);
      if (path === "/uploads" && request.method === "GET") return await handleUploads(request, env);
      if (path === "/delete-file" && request.method === "POST") return await handleDeleteFile(request, env);
      if (path === "/claps" && request.method === "GET") return await handleClapCount(request, env);
      if (path === "/clap" && request.method === "POST") return await handleClap(request, env);
      return jsonResponse(request, env, { error: "Not found." }, 404);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse(request, env, { error: error.message }, error.status);
      }
      console.error("Unexpected error", error);
      return jsonResponse(request, env, { error: "The server had a problem. Try again." }, 500);
    }
  },
};
