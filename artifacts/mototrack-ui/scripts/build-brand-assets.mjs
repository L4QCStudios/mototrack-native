// Reproducible assets from the approved mark and single token source.
// Uses the workspace's ImageMagick, never invents a separate icon design.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
const root = new URL("../", import.meta.url);
const tokens = JSON.parse(readFileSync(new URL("tokens.json", root), "utf8"));
const brand = Object.fromEntries(Object.entries(tokens.brand).filter(([key]) => !key.startsWith("$")).map(([key, value]) => [key, value.$value]));
const mark = readFileSync(new URL("assets/logo-mark.svg", root), "utf8");
if (/<script|foreignObject|\bon\w+=|\bhref=/i.test(mark)) throw new Error("Unexpected active SVG content");
const inner = mark.replace(/<svg[^>]*>/, "").replace("</svg>", "").trim();
const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 96 96"><rect width="96" height="96" fill="${brand.asphalt}"/><g transform="translate(18 18)">${inner}</g></svg>`;
for (const dir of ["public", "assets"]) mkdirSync(new URL(dir, root), { recursive: true });
writeFileSync(new URL("assets/app-icon.svg", root), tile);
for (const [name, size] of [["icon-192.png",192],["icon-512.png",512],["apple-touch-icon.png",180],["app-icon.png",1024]]) {
  execFileSync("convert", ["-background", brand.asphalt, fileURLToPath(new URL("assets/app-icon.svg", root)), "-resize", `${size}x${size}`, fileURLToPath(new URL(`public/${name}`, root))]);
}
if (process.argv[2]) {
  // Explicit optional consumer path keeps this package portable as a template.
  const app = pathToFileURL(resolve(process.argv[2]) + "/");
  mkdirSync(new URL("public", app), { recursive: true });
  mkdirSync(new URL("assets/images", app), { recursive: true });
  for (const file of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) {
    writeFileSync(new URL(`public/${file}`, app), readFileSync(new URL(`public/${file}`, root)));
  }
  writeFileSync(new URL("public/favicon.svg", app), readFileSync(new URL("public/favicon.svg", root)));
  writeFileSync(new URL("assets/images/icon.png", app), readFileSync(new URL("public/app-icon.png", root)));
  writeFileSync(new URL("assets/images/splash-logo.png", app), readFileSync(new URL("public/icon-512.png", root)));
  writeFileSync(new URL("public/manifest.webmanifest", app), JSON.stringify({
  name: "MotoTrack", short_name: "MotoTrack", description: "Record rides, share with your crew, and keep your motorcycle garage.",
  start_url: "/", scope: "/", display: "standalone", orientation: "portrait",
  background_color: brand.asphalt, theme_color: brand.orange,
  icons: [{src:"/icon-192.png",sizes:"192x192",type:"image/png"},{src:"/icon-512.png",sizes:"512x512",type:"image/png"}],
  }, null, 2) + "\n");
}
console.log("Generated MotoTrack brand assets" + (process.argv[2] ? " and copied them to the selected Expo app." : "."));
