# CineCam admin

This is the CineCam reports admin site. It is separate from the public CineCam website. It shows install answers and bug reports that players chose to send. Those reports are stored in English, whichever language the player uses in the mod.

The live page is `https://etaif725.github.io/cinecam-admin/`.

## Connect Supabase

Use a dedicated CineCam Supabase project. Do not put the service role key in this folder.

1. In the public site repo, run `supabase/install_answers.sql` in that project.
2. Deploy `supabase/functions/cinecam` with JWT verification off, because the installer is public.
3. Put the project URL, publishable or anon key, and function URL in `config.js`:

```js
window.CINECAM_ADMIN = {
  supabaseUrl: "https://YOUR-PROJECT.supabase.co",
  supabaseAnonKey: "YOUR-PUBLISHABLE-OR-ANON-KEY",
  apiUrl: "https://YOUR-PROJECT.supabase.co/functions/v1/cinecam"
};
```

4. Put only the public function URL in the mod `install_share.json` as `share_url`.
5. In Auth, turn off public sign-up. Create the admin user, then set `app_metadata.role` to `cinecam_admin`.

The live admin site is already pointed at the CineCam Supabase project. Public signup stays off. Only the admin user can open the reports.

For local checks, run `share_server.py` from the public site repo with `CINECAM_SUPABASE_URL` and `CINECAM_SUPABASE_ANON_KEY` set. On localhost this admin site talks to `http://127.0.0.1:8787` when `apiUrl` is empty.
