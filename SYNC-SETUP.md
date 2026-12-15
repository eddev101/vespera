# Vespera Cloud Sync setup

The GitHub Pages app remains static. Cloud sync runs as a Vercel serverless function and stores encrypted-in-transit app data in a private Supabase table. No Gmail account or Vespera email sign-in is involved.

## 1. Create the Supabase database

1. Create a Supabase project.
2. Open **SQL Editor** and run the complete contents of `supabase/vespera-sync.sql`.
3. In **Project Settings → API**, copy the Project URL and the **service_role** key. Keep the service-role key secret; it must only be entered as a Vercel environment variable.

## 2. Deploy the sync API on Vercel

1. Import this GitHub repository into Vercel as a new project named `vespera-sync` (or use another project name).
2. Keep the project root at the repository root. Vercel will detect `api/sync.js` as a serverless function.
3. Add these Environment Variables for Production:
   - `SUPABASE_URL` = your Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase service-role key
   - `VESPERA_ORIGIN` = `https://eddev101.github.io`
4. Deploy. The API should be available at `https://vespera-sync.vercel.app/api/sync`.

If Vercel assigns a different domain, update `syncApi` in `config.js` to that exact `https://YOUR-DOMAIN/api/sync` URL and commit the change. The allowed browser origin must remain the GitHub Pages origin above.

## 3. Publish the frontend

Merge the Vespera cloud-sync changes into `main`. GitHub Pages will publish the updated Settings page. On the first device, open **Settings → Vespera Sync → Set up cloud sync**. Keep the displayed one-time 10-digit code. On each additional device, open the same page, enter the code and choose **Pair device**. Generate a fresh code from an already paired device for every further device.

Once paired, changes to profiles, My Lists, preferences and Continue Watching progress are uploaded automatically. The local copy remains available if the network is temporarily unavailable; the next local change triggers another sync attempt.

## Security notes

- The app's device credential is a random 256-bit token stored in that browser's local storage. Anyone with access to that browser profile can use its paired device.
- Pairing codes are single-use and expire after ten minutes. Treat them like passwords while pairing.
- Supabase access is performed only by the Vercel function using the service-role key. Never put that key in `config.js`, GitHub Pages, or browser code.
- The sync service stores profiles, list metadata, preferences and playback progress; it does not store video files or playback provider credentials.
- Disconnecting removes that browser's device credential. It does not erase the shared cloud vault or other paired devices.

A new commit pushed to the configured Vercel Production Branch triggers a new Production deployment.
