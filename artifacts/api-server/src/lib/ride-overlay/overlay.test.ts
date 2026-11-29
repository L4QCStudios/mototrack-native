import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { inflateSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import express from "express";
import { Resvg } from "@resvg/resvg-wasm";
import { pool } from "@workspace/db";
import router from "../../routes/redline";
import { overlayModel, exportRoute } from "./model";
import { buildOverlaySvg } from "./art";
import { renderOverlay } from "./render";
import { downloadDestination, ridePromotion } from "./promotion";
import jsQR from "jsqr";

const options = { layout: "strip" as const, ink: "light" as const, units: "mi" as const,
  stats: ["distance", "time", "average"] as Array<"distance" | "time" | "average" | "top">, include_route: false, include_title: false };
/** Decode real 8-bit RGBA PNG scanlines, not just a file extension assertion. */
function decodePng(png: Buffer) {
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.equal(png[24], 8); assert.equal(png[25], 6); assert.equal(png[28], 0);
  const chunks: Buffer[] = [], types: string[] = [];
  for (let p = 8; p < png.length;) {
    const size = png.readUInt32BE(p), type = png.toString("ascii", p + 4, p + 8); types.push(type);
    if (type === "IDAT") chunks.push(png.subarray(p + 8, p + 8 + size));
    p += size + 12;
  }
  assert.equal(types.at(-1), "IEND"); assert.ok(!types.includes("eXIf"));
  const raw = inflateSync(Buffer.concat(chunks)), stride = width * 4, pixels = Buffer.alloc(stride * height);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c);
    return x <= y && x <= z ? a : y <= z ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]; assert.ok(filter <= 4);
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x, a = x >= 4 ? pixels[i - 4] : 0, b = y ? pixels[i - stride] : 0, c = y && x >= 4 ? pixels[i - stride - 4] : 0;
      const prediction = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? Math.floor((a + b) / 2) : paeth(a, b, c);
      pixels[i] = (raw[y * (stride + 1) + x + 1] + prediction) & 255;
    }
  }
  return { width, height, pixels };
}
test("overlay values preserve ride-time precision, unknown measurements and international units", () => {
  const row = { title: "Home address", ride_date: "2026-11-28", distance_mi: 10, duration_min: 60 + 1 / 60, avg_speed_mph: 10, max_speed_mph: null };
  const m = overlayModel(row, { ...options, units: "km", stats: ["distance", "time", "average", "top"] }, []);
  assert.deepEqual(m.stats.map(s => s.value), ["16.1", "1:00:01", "16.1", "N/A"]);
  assert.equal(m.stats[2].unit, "km/h"); assert.equal(m.title, ""); assert.deepEqual(m.route, []);
});
test("exports hide endpoints and privacy zones, keep segment gaps and never invent legacy trace geometry", () => {
  const line = Array.from({ length: 150 }, (_, i) => ({ lat: 40, lng: -105 + i * .001 }));
  const row = { simplified_route: line };
  const route = exportRoute(row, [{ lat: 40, lng: -104.925, radius_m: 500 }]);
  assert.ok(route.length > 2); assert.ok(route.filter(p => p.breakBefore).length >= 2);
  assert.ok(route.every(p => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
  assert.ok(route.every(p => Object.keys(p).every(k => ["x", "y", "breakBefore"].includes(k))));
  assert.deepEqual(exportRoute(row, [{ lat: 40, lng: -105, radius_m: 50000 }]), []);
  assert.deepEqual(exportRoute({ simplified_route: line.slice(0, 3) }, []), []);
  assert.deepEqual(exportRoute({ trace: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, []), []);
});
test("original artwork keeps dates optional, escapes titles and preserves route breaks", () => {
  const model = { title: '<script>alert("x")</script>', date: "2026-11-28", stats: [{ label: "TIME", value: "12:34", unit: "" }],
    route: [{ x: 0, y: 0 }, { x: .2, y: .4 }, { x: .7, y: .6, breakBefore: true }, { x: 1, y: 1 }] };
  const a = buildOverlaySvg(model, options);
  assert.ok(!a.svg.includes("<script>")); assert.ok(!a.svg.includes(model.date)); assert.ok(!a.svg.includes("<image"));
  assert.ok(a.svg.includes("Moto")); assert.ok(a.svg.includes("Track")); assert.equal(a.route_included, false);
  const b = buildOverlaySvg(model, { ...options, include_title: true, include_route: true });
  assert.ok(b.svg.includes("&lt;script&gt;")); assert.ok(b.svg.includes(model.date)); assert.equal(b.route_included, true);
  const routePath = b.svg.match(/d="([^"]+)" fill="none" stroke="[^"]+" stroke-opacity="0.35"/)?.[1] ?? "";
  assert.equal((routePath.match(/M/g) ?? []).length, 2);
});
test("real PNGs have transparent corners, visible glyphs and both layouts; write review samples", async () => {
  const model = { title: "Coastal coffee loop", date: "2026-11-28",
    stats: [{ label: "DISTANCE", value: "42.8", unit: "mi" }, { label: "RIDE TIME", value: "1:03:33", unit: "" },
      { label: "AVG SPEED", value: "40.4", unit: "mph" }, { label: "TOP SPEED", value: "N/A", unit: "mph" }],
    route: Array.from({ length: 40 }, (_, i) => ({ x: i / 39, y: .5 + Math.sin(i * .22) * .3, breakBefore: i === 20 })) };
  const dir = resolve("generated-artifacts/overlay-checks"); await mkdir(dir, { recursive: true });
  for (const layout of ["strip", "stamp"] as const) {
    const config = { ...options, layout, include_title: true, include_route: true }, out = await renderOverlay(model, config);
    const decoded = decodePng(out.png); assert.equal(decoded.width, out.width); assert.equal(decoded.height, out.height);
    assert.equal(decoded.pixels[3], 0); assert.equal(decoded.pixels.at(-1), 0);
    let visible = 0, transparent = 0;
    for (let p = 3; p < decoded.pixels.length; p += 4) { if (decoded.pixels[p] > 200) visible++; if (!decoded.pixels[p]) transparent++; }
    assert.ok(visible > 1000); assert.ok(transparent > decoded.width * decoded.height * .5);
    await writeFile(resolve(dir, `${layout}-transparent.png`), out.png);
    const buffers = await Promise.all([
      readFile(resolve("artifacts/api-server/node_modules/@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf")),
      readFile(resolve("artifacts/api-server/node_modules/@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf")),
    ]);
    const art = buildOverlaySvg(model, config);
    const svg = art.svg.replace(/(<svg[^>]*>)/, '$1<rect width="100%" height="100%" fill="#14161A"/>');
    const preview = new Resvg(svg, { font: { fontBuffers: buffers } }), image = preview.render();
    try { await writeFile(resolve(dir, `${layout}-preview.png`), image.asPng()); } finally { image.free(); preview.free(); }
  }
  const a = await renderOverlay(model, options);
  const b = await renderOverlay({ ...model, stats: [{ label: "DISTANCE", value: "987.6", unit: "mi" }, ...model.stats.slice(1)] }, options);
  assert.notDeepEqual(a.png, b.png, "numeric glyphs must render, not disappear due to missing fonts");
});
test("PNG endpoint is owner-only, validates options and never changes ride visibility", async () => {
  assert.notEqual(process.env.NODE_ENV, "production");
  const uid = `overlay-test-${randomUUID()}`, other = `overlay-test-${randomUUID()}`, rideId = randomUUID();
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { Object.assign(req, { auth: Object.assign(() => ({ userId: req.header("x-test-viewer") || null, tokenType: "session_token" }),
    { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} } }); next(); });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1"); await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline/rides/${rideId}/overlay`;
  const call = async (owner?: string, data: unknown = options, expected?: string) => {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(owner ? { "x-test-viewer": owner } : {}),
      ...(expected ? { "X-Overlay-Account": expected } : {}) }, body: JSON.stringify(data) });
    return { status: r.status, body: await r.json() as any, cache: r.headers.get("Cache-Control") };
  };
  const previousDownloadUrl = process.env.MOTOTRACK_DOWNLOAD_URL;
  delete process.env.MOTOTRACK_DOWNLOAD_URL;
  try {
    for (const id of [uid, other]) await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Overlay test')", [id, id + "@example.invalid"]);
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,distance_mi,duration_min,avg_speed_mph,visibility)
      VALUES($1,$2,'Private ride','2026-11-28',12.3,30.5,24.2,'private')`, [rideId, uid]);
    assert.equal((await call()).status, 401); assert.equal((await call(other)).status, 404);
    assert.equal((await call(uid, options, other)).status, 403);
    assert.equal((await call(uid, { ...options, stats: [] })).status, 400);
    assert.equal((await call(uid, { ...options, stats: ["time", "time"] })).status, 400);
    const result = await call(uid); assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.mime_type, "image/png"); assert.match(result.body.filename, /\.png$/);
    assert.equal(result.body.route_included, false); assert.ok(!result.body.filename.includes("2026-11-28"));
    assert.equal(result.body.app_download_url, null); assert.equal(result.body.share_text, null);
    decodePng(Buffer.from(result.body.png_base64, "base64"));
    process.env.MOTOTRACK_DOWNLOAD_URL = "https://example.com/mototrack";
    const card = await call(uid, { ...options, layout: "card", app_download_url: "https://attacker.invalid/app" });
    assert.equal(card.status, 200); assert.equal(card.body.app_download_url, process.env.MOTOTRACK_DOWNLOAD_URL);
    assert.equal(card.cache, "private, no-store");
    assert.ok(card.body.share_text.includes(process.env.MOTOTRACK_DOWNLOAD_URL));
    const decoded = decodePng(Buffer.from(card.body.png_base64, "base64"));
    assert.equal(decoded.width, 1080); assert.equal(decoded.height, 1350);
    assert.equal(jsQR(new Uint8ClampedArray(decoded.pixels), decoded.width, decoded.height)?.data, process.env.MOTOTRACK_DOWNLOAD_URL);
    await pool.query("UPDATE redline_users SET language='es' WHERE id=$1", [uid]);
    const spanish = await call(uid, { ...options, layout: "card" });
    assert.equal(spanish.status, 200);
    assert.notEqual(spanish.body.share_text, card.body.share_text);
    assert.ok(spanish.body.share_text.includes(process.env.MOTOTRACK_DOWNLOAD_URL));
    assert.equal((await pool.query("SELECT visibility FROM rides WHERE id=$1", [rideId])).rows[0].visibility, "private");
    await pool.query("UPDATE rides SET is_deleted=true WHERE id=$1", [rideId]); assert.equal((await call(uid)).status, 404);
  } finally {
    if (previousDownloadUrl === undefined) delete process.env.MOTOTRACK_DOWNLOAD_URL;
    else process.env.MOTOTRACK_DOWNLOAD_URL = previousDownloadUrl;
    await pool.query("DELETE FROM rides WHERE id=$1", [rideId]); await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [[uid, other]]);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
test("app promotion refuses preview addresses, credentials and tokens rather than inventing a destination", () => {
  assert.equal(downloadDestination(""), null);
  assert.equal(downloadDestination(" https://example.com/mototrack "), "https://example.com/mototrack");
  for (const value of ["http://example.com/app", "https://localhost/app", "https://127.0.0.1/app",
    "https://private.example.replit.dev/app", "https://user:password@example.com/app",
    "https://example.com/app?access_token=private", "https://example.com/app#session=private",
    "https://example.com/" + "x".repeat(200)]) assert.throws(() => downloadDestination(value));
});
test("standalone PNG is opaque, branded, scannable and omits private ride extras by default", async () => {
  const model = { title: "Private address <script>", date: "2026-11-28",
    stats: [{ label: "DISTANCE", value: "42.8", unit: "mi" }, { label: "RIDE TIME", value: "1:03:33", unit: "" },
      { label: "AVG SPEED", value: "40.4", unit: "mph" }],
    route: [{ x: 0, y: 0 }, { x: 1, y: 1 }] };
  const config = { ...options, layout: "card" as const };
  const promotion = ridePromotion("https://example.com/mototrack");
  const art = buildOverlaySvg(model, config, promotion);
  assert.ok(art.svg.includes("Moto")); assert.ok(art.svg.includes("Track"));
  assert.ok(!art.svg.includes(model.date)); assert.ok(!art.svg.includes("Private address"));
  assert.equal(art.route_included, false); assert.ok(!art.svg.includes("<image"));
  const image = await renderOverlay(model, config, promotion), decoded = decodePng(image.png);
  assert.equal(decoded.width, 1080); assert.equal(decoded.height, 1350);
  for (let p = 3; p < decoded.pixels.length; p += 4) assert.equal(decoded.pixels[p], 255);
  assert.equal(jsQR(new Uint8ClampedArray(decoded.pixels), decoded.width, decoded.height)?.data, promotion.url);
  const enabled = buildOverlaySvg(model, { ...config, include_route: true, include_title: true }, promotion);
  assert.equal(enabled.route_included, true); assert.ok(enabled.svg.includes("&lt;script&gt;"));
  const withoutLink = ridePromotion("");
  const unconfigured = buildOverlaySvg(model, config, withoutLink);
  assert.equal(withoutLink.qrSvg, null); assert.equal(withoutLink.shareText, null);
  assert.ok(!unconfigured.svg.includes("https://")); assert.ok(!unconfigured.svg.includes("Get MotoTrack"));
  const dir = resolve("generated-artifacts/overlay-checks"); await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, "card-link-test.png"), image.png);
  await writeFile(resolve(dir, "card-preview.png"), (await renderOverlay(model, config, withoutLink)).png);
  const long = ridePromotion("https://example.com/" + "x".repeat(175));
  const longArt = buildOverlaySvg(model, config, long);
  assert.ok(!longArt.svg.includes("..."), "the printed destination must not become a truncated false link");
  const longImage = decodePng((await renderOverlay(model, config, long)).png);
  assert.equal(jsQR(new Uint8ClampedArray(longImage.pixels), longImage.width, longImage.height)?.data, long.url);
});
