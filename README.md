# Hot Beam Productions

The public website and staff admin run together in Next.js. Visitors can request production, ask about rentals or send a general message. Staff edit content and review inquiries in admin. Replies and scheduling stay in the shared Gmail inbox.

## Run a private preview

1. Use Node.js 22 or 24 with npm. From this checkout, run `npm ci`.
2. Run `npm run preview` and keep the terminal open. No credentials are needed.
3. Open the [homepage](http://127.0.0.1:3210/), [corporate events](http://127.0.0.1:3210/corporate-events), [laser inventory](http://127.0.0.1:3210/rentals/lightspace-unicorn-40w-fb4) or [admin](http://127.0.0.1:3210/admin). Try a draft, preview it on a phone and desktop, then publish it locally.
4. Use invented details for inquiries. The local server simulates email and text delivery, bypasses the sign-in and spam checks, and keeps drafts, uploads and inquiries in the ignored `.hotbeam/` directory. Stop the server and move that directory aside to start fresh. Keep this preview on loopback. Do not tunnel it to the internet.
5. To check an editor without inquiry access, stop the server and run `HB_LOCAL_ROLE=editor npm run preview`. Restart without the flag to restore local history access.

## Verify changes

Run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`.

- While the default local preview is running, use `npm run test:preview` in a second terminal. This uses Chrome, creates three synthetic inquiries and checks forms, private previews, media access and responsive layouts.
- For a production build check, use a clean checkout without live credentials. Run `npm run start -- --hostname 127.0.0.1 --port 3211` after the build. In a separate terminal run `npm run test:site` to check the bundled public pages, metadata, links, redirects and restricted routes. The compiled server never enables the local sign-in bypass.
- `npm run dev` is for normal development with your own isolated services. Do not point development at live customer data.

## Release

The public site and admin ship together from `main` as a Next.js application with Node.js API routes. Review deployments before changing production data or access rules. Keep credentials and launch records outside the repository.

- Production uses Google sign-in, a Vercel workload identity for server access to Firestore and the permissions in `firestore.rules`. Configure the browser's Firebase settings before building.
- The inquiry endpoint stores accepted requests in Firestore. The `worker-mail/` service handles staff notifications. The older `worker/` service supports legacy forms. Maintenance and retries run on the schedule in `vercel.json`.
- The `worker-media/` service stores uploads in a private R2 bucket. Configure each Worker's signing secret in both Cloudflare and the server environment. Deploy Workers separately from the website.
- Validate changes with synthetic data locally. Use separate projects and credentials for hosted test environments.

The initial website content lives in `src/data/` and `src/lib/catalogue-seed.ts`. Published changes and drafts use separate Firestore documents. The old `sync:fallback-*` scripts read the previous website format and can overwrite the reviewed catalogue. Keep them out of builds and releases.
