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
static; remote editing requires a separately deployed GitHub OAuth service.
The included OAuth service keeps the GitHub client secret off GitHub Pages:

1. Create a GitHub OAuth App. Set its callback URL to the deployed OAuth
   service URL plus `/callback`, for example
   `https://cms-auth.example.com/callback`.
2. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and
   `OAUTH_ALLOWED_ORIGIN=https://nikhil-sapdev.github.io` in the OAuth hosting
   environment. Set `OAUTH_PUBLIC_URL` to the public HTTPS OAuth service origin
   when it differs from the host's internal URL. `PORT` may also be set.
3. Deploy `oauth/server.js` on a Node-compatible host.
4. Update `src/admin/config.yml`:

   ```yaml
   base_url: https://cms-auth.example.com
   auth_endpoint: auth
   ```

5. Grant repository write access to each authorized GitHub account. Decap CMS
   writes through the GitHub API; GitHub repository permissions are the
   authorization boundary.

Do not put `GITHUB_CLIENT_SECRET` in Decap config or in this repository.
The local admin needs no OAuth service or credentials. Run the remote service
with:

```sh
GITHUB_CLIENT_ID=... GITHUB_CLIENT_SECRET=... npm run oauth
```

## GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the
build and deployment source. After this setup reaches `main`, the workflow
deploys on every push to `main` and can also be run manually from the Actions
tab. The site will be available at <https://nikhil-sapdev.github.io/CapM/>.

If the repository is renamed or moved, update the `pathPrefix` in
`eleventy.config.js`, the CMS repository and upload URL in
`src/admin/config.yml`, and the URLs above.
