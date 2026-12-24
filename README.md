# CapM

A starter site for SAP Cloud Application Programming Model tutorials, built with
[Eleventy](https://www.11ty.dev/) and Markdown.

## Local setup

Install Node.js 22, then run:

```sh
npm ci
npm run start
```

Visit <http://localhost:8080/CapM/>. Run `npm run build` to generate the site
in `_site/`.

## Writing tutorials

Open <https://nikhil-sapdev.github.io/CapM/admin/> and press **Sign in with
GitHub**. After that you can write a tutorial and publish it.

GitHub checks your password. Your browser gets only a short ticket from the
Cloudflare Worker. The GitHub write token is a Worker secret, so it never
reaches the browser and it is not in this repository. All of this uses free
plans. No card is needed.

### One-time setup

Two accounts are enough: GitHub and Cloudflare (free plan).

These steps use only the Cloudflare web page. You do not need a command line.

1. **Make a GitHub token.** Open
   <https://github.com/settings/personal-access-tokens/new>. Pick only the
   `nikhil-sapdev/CapM` repository and give it **Contents: Read and write**.
   Copy the token. You will paste it in step 4.
2. **Make a GitHub OAuth App.** Open
   <https://github.com/settings/developers> → **New OAuth App**. Set the
   homepage to `https://nikhil-sapdev.github.io/CapM/`. Set the callback URL to
   `https://capm-admin.nikhil-nonwork.workers.dev/callback`. Copy the **Client
   ID** and make a **Client secret**.
3. **Make the Worker.** In <https://dash.cloudflare.com/> open **Workers &
   Pages** → **Create** → **Worker**. Give it the name `capm-admin`, then press
   **Deploy**. Open **Edit code**, delete what is there, paste all of
   `worker/index.js`, and press **Deploy** again. Copy the address it shows.
4. **Add the values.** In the Worker open **Settings** → **Variables and
   Secrets** and add six values:

   | Name | Kind | Value |
   | --- | --- | --- |
   | `GITHUB_TOKEN` | Secret | The token from step 1. |
   | `GITHUB_CLIENT_SECRET` | Secret | The secret from step 2. |
   | `SESSION_SECRET` | Secret | Any long random text of your own. |
   | `GITHUB_CLIENT_ID` | Text | The Client ID from step 2. |
   | `ALLOWED_GITHUB_LOGINS` | Text | Your GitHub name, `nikhil-sapdev`. |
   | `ALLOWED_ORIGINS` | Text | `https://nikhil-sapdev.github.io` |

   Save, then press **Deploy** once more.
5. **Point the page at the Worker.** Put the Worker address in
   `src/admin/admin-config.js`, then push to `main`.

### Publish a post

Fill the title, date, page address, description, topics and body. The **Write**
and **Preview** tabs show the Markdown and the rendered page. Drop, paste or
choose an image to upload it to `src/assets/uploads/`. Press **Publish**: the
Worker commits the Markdown to `main`, and GitHub Pages rebuilds the site in
about a minute.

Sign-in lasts seven days. Press **Sign out** on a shared computer.

You can also add a Markdown file in `src/tutorials/` by hand, following
`src/tutorials/welcome.md`. Only trusted authors should edit these files, because
Markdown can contain HTML.

The older Decap CMS files (`src/admin/config.yml`, `oauth/server.js`, and the
`cms` and `oauth` scripts) are not used by this editor.

### What the Worker does

| Path | Method | Job |
| --- | --- | --- |
| `/login` | GET | Sends you to GitHub. It asks for no repo rights. |
| `/callback` | GET | Gets your GitHub name, checks it, and returns a ticket. |
| `/me` | GET | Says which account the ticket belongs to. |
| `/publish` | POST | Writes `src/tutorials/<address>.md` to `main`. |
| `/upload` | POST | Writes an image to `src/assets/uploads/`. |

Only names in `ALLOWED_GITHUB_LOGINS` may use the last three. If that list is
empty, the Worker refuses every call.

To check the Worker without deploying it, run `node worker/check-local.mjs`.
That file uses fake GitHub answers and needs no account.

## GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the
build and deployment source. The workflow deploys on every push to `main` and
can also be run manually from the Actions tab. The site is available at
<https://nikhil-sapdev.github.io/CapM/>.

If the repository is renamed or moved, update the `pathPrefix` in
`eleventy.config.js`, the `OWNER`, `REPO` and `SITE` values in
`src/admin/admin.js`, the same values at the top of `worker/index.js`, and the
URLs above.
