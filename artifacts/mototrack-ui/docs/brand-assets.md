# Brand assets

`assets/logo-mark.svg` contains the approved M-route geometry. Native and web
Logo components reproduce that geometry using the shared palette. Application
icons are generated from this same mark, not separate artwork.

## Reproduce the files

ImageMagick's `convert` command is required for PNG generation.

From this package directory:

```sh
node scripts/build-tokens.mjs
node scripts/build-brand-assets.mjs
```

This generates only files within this package: the app-icon SVG, 1024px app
icon, 192px/512px PWA icons and 180px Apple touch icon. The token build generates
the favicon. No mobile application location is hardcoded into the generator.

To copy the generated files into an existing Expo consumer, explicitly supply
its directory. From this workspace root:

```sh
node artifacts/mototrack-ui/scripts/build-brand-assets.mjs artifacts/redline
```

The optional copy step updates the selected application's icon, splash image,
public icons, favicon and PWA manifest. It does not change native identifiers,
permissions, URI schemes or deployment configuration.

The existing MotoTrack consumer has matching static `app.json` metadata.
Changes to installed native icons, splash screens and display names require a
new native binary; they do not replace the Expo Go container's own app icon.
