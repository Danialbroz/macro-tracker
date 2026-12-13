Live at https://macro-tracker-dan.pages.dev (Cloudflare Pages). The old GitHub Pages copy stays up until the data is confirmed copied.

After every change: run `.\deploy.ps1`, then commit and push to main. A push alone does not update Cloudflare.
A new file the site needs must also be listed in `deploy.ps1`.
Changing the web address loses the browser's saved data (localStorage is per address). The app also syncs to the user's Puter account, so signing in to Puter on the new address brings the data back.

## PIN lock
One PIN protects the whole site. It lives in Cloudflare secrets (`APP_PIN` and `SESSION_KEY`), never in a file, never in chat, never committed. While `APP_PIN` is not set, the lock is off.
The code is `lib/pin.mjs`, run by `functions/_middleware.js`. The wrong-PIN counter (`Guard`) lives in the `macrotracker-guard` worker (`worker/`), so `deploy.ps1` deploys that worker first.
`sw.js` caches only OK answers, so the PIN page (401) is never cached. Offline, the app opens from the cache if the PIN was entered before; a first visit offline shows nothing.
To set or change the PIN, run in your own terminal (the site is a Pages project, so use `pages secret`, not `secret`):
`npx wrangler pages secret put APP_PIN --project-name macro-tracker-dan`
Then type the new value at the prompt. A new `SESSION_KEY` is piped in, never pasted: `(-join ((1..48) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })) | npx wrangler pages secret put SESSION_KEY --project-name macro-tracker-dan`. Changing either one signs everyone out. Pages applies a new secret only to the next deployment, so run `.\deploy.ps1` afterwards.
To test locally with a made-up PIN: put `APP_PIN=123456` and `SESSION_KEY=test` in a `.dev.vars` file (it is git-ignored; delete it after), start the guard with `npx wrangler@4 dev -c worker/wrangler.toml --port 8788 --inspector-port 9230`, then the site with `npx wrangler@4 pages dev --port 8789 --inspector-port 9231 --do GUARD=Guard@macrotracker-guard`. Stopping a dev server can leave `workerd` holding the port: kill it before each fresh run.
