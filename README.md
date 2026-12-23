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

To use the admin panel, start the site as above and, in another terminal, run:

```sh
npm run cms
```

Open <http://localhost:8080/CapM/admin/> and create or edit a tutorial. The
admin loads Decap CMS from jsDelivr, so an internet connection is required. The
local CMS server writes Markdown and uploads to this checkout; review and commit
the changes, then push them to `main` to publish. Do not expose the local CMS
server to the internet.

Alternatively, add a Markdown file in `src/tutorials/` with `title` and `date`
front matter, following `src/tutorials/welcome.md`. Images can be stored in
`src/assets/uploads/` and referenced as `/CapM/assets/uploads/filename`.
Only trusted authors should be allowed to edit Markdown, which can contain HTML.

The deployed admin does not provide remote login by itself. GitHub Pages is
static; remote editing would require a separately configured GitHub OAuth
service for Decap CMS. The local admin needs no OAuth service or credentials.

## GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the
build and deployment source. After this setup reaches `main`, the workflow
deploys on every push to `main` and can also be run manually from the Actions
tab. The site will be available at <https://nikhil-sapdev.github.io/CapM/>.

If the repository is renamed or moved, update the `pathPrefix` in
`eleventy.config.js`, the CMS repository and upload URL in
`src/admin/config.yml`, and the URLs above.
