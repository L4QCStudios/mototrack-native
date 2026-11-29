import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { buildOverlaySvg, type OverlayArtModel, type OverlayArtOptions, type OverlayPromotion } from "./art";

const requireAsset = createRequire(resolve(process.cwd(), "package.json"));
const asset = (id: string) => requireAsset.resolve(id, { paths: [process.cwd(), resolve(process.cwd(), "artifacts/api-server")] });
let resources: Promise<Uint8Array[]> | undefined;
function fonts() {
  return resources ??= (async () => {
    const buffers = await Promise.all([
      readFile(asset("@resvg/resvg-wasm/index_bg.wasm")),
      readFile(asset("@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf")),
      readFile(asset("@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf")),
    ]);
    await initWasm(buffers[0]);
    return buffers.slice(1);
  })().catch(e => { resources = undefined; throw e; });
}
export async function renderOverlay(model: OverlayArtModel, options: OverlayArtOptions, promotion?: OverlayPromotion) {
  const fontBuffers = await fonts(), art = buildOverlaySvg(model, options, promotion);
  const renderer = new Resvg(art.svg, { font: { fontBuffers, defaultFontFamily: "Space Grotesk" } });
  try {
    const image = renderer.render();
    try { return { png: Buffer.from(image.asPng()), width: art.width, height: art.height, route_included: art.route_included }; }
    finally { image.free(); }
  } finally { renderer.free(); }
}
