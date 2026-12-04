# MotoTrack PWA

The production build exports Expo's web app to `static-build/web`, alongside
the existing native Expo manifests and bundles. The production server serves the
web export at `/` and keeps the optional Expo Launch page at `/download`.

The PWA manifest is `/manifest.json`; its public PNG icons are 192×192 and
512×512. The Expo document template links the manifest and registers `/sw.js`.
The service worker precaches the public app shell and its referenced Expo
scripts/styles, then caches those static app assets as they are requested. It
does not cache account pages, personal rides, API responses or authenticated
media. The app can reopen its shell offline, but account data and ride syncing
still need a network connection.

`static-build/` is deliberately included in the Replit deployment image because
the production server reads the built web app and native manifests from it.
It remains excluded from Git through the artifact's `.gitignore`.

When published, confirm the deployment remains public and enter the production
site URL in PWABuilder. The current Play Console application ID is
`com.l4qcstudios.mototrack`. PWABuilder packaging and Play submission are
separate from the Replit publishing step.

Run the PWA asset and static-server checks with:

```sh
pnpm --filter @workspace/scripts run test:pwa
```
