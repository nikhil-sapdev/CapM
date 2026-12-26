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

The workflow deploys the site on every push to `main`. The site is available at
<https://nikhil-sapdev.github.io/CapM/>.
