const http = require("node:http");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const port = Number(process.env.PORT || 3000);
const clientId = process.env.GITHUB_CLIENT_ID;
const clientSecret = process.env.GITHUB_CLIENT_SECRET;
const allowedOrigin = process.env.OAUTH_ALLOWED_ORIGIN || "http://localhost:8080";
const publicUrl = process.env.OAUTH_PUBLIC_URL;

function sendHtml(response, status, html) {
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(html);
}

function secureCookie(request) {
  return request.headers["x-forwarded-proto"] === "https" ||
    request.socket.encrypted;
}

if (!clientId || !clientSecret) {
  console.error(
    "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET before starting OAuth.",
  );
  process.exit(1);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (url.pathname === "/health") {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("ok");
    return;
  }

  if (url.pathname === "/auth") {
    const state = crypto.randomBytes(24).toString("hex");
    const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
    const callbackUrl = publicUrl
      ? new URL("/callback", publicUrl).toString()
      : `${url.origin}/callback`;
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", callbackUrl);
    authorizeUrl.searchParams.set("scope", "repo");
    authorizeUrl.searchParams.set("state", state);

    const cookie = [
      `decap_oauth_state=${state}`,
      "HttpOnly",
      "SameSite=Lax",
      "Path=/",
      "Max-Age=600",
      secureCookie(request) ? "Secure" : "",
    ].filter(Boolean).join("; ");

    response.writeHead(302, {
      Location: authorizeUrl.toString(),
      "Set-Cookie": cookie,
      "Cache-Control": "no-store",
    });
    response.end();
    return;
  }

  if (url.pathname === "/callback") {
    const cookieState = (request.headers.cookie || "")
      .split(";")
      .map((item) => item.trim())
      .find((item) => item.startsWith("decap_oauth_state="))
      ?.split("=")[1];
    const returnedState = url.searchParams.get("state");

    if (!cookieState || !returnedState ||
      cookieState.length !== returnedState.length ||
      !crypto.timingSafeEqual(
        Buffer.from(cookieState),
        Buffer.from(returnedState),
      )) {
      sendHtml(response, 400, "<p>Invalid OAuth state.</p>");
      return;
    }

    const code = url.searchParams.get("code");
    if (!code) {
      sendHtml(response, 400, "<p>GitHub did not return an authorization code.</p>");
      return;
    }

    try {
      const tokenResponse = await fetch(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
          }),
        },
      );
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || "GitHub token exchange failed");
      }

      const payload = JSON.stringify({
        token: tokenData.access_token,
        provider: "github",
      });
      sendHtml(response, 200, `<!doctype html>
<html lang="en">
  <body>
    <p>Signed in. This window will close.</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(
          "authorization:github:success:" + ${JSON.stringify(payload)},
          ${JSON.stringify(allowedOrigin)}
        );
        window.close();
      }
    </script>
  </body>
</html>`);
    } catch (error) {
      sendHtml(response, 502, `<p>${error.message}</p>`);
    }
    return;
  }

  sendHtml(response, 404, "<p>Not found</p>");
});

server.listen(port, () => {
  console.log(`GitHub OAuth service listening on port ${port}`);
});
