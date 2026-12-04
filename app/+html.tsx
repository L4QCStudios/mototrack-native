import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";
import tokens from "@/lib/mototrack-ui/src/generated/tokens";
import { BOOT_PLACEHOLDER_ID, STARTUP_EXIT_MS } from "@/lib/startup-config";

const b = tokens.foundation.brand;
const L = tokens.foundation.logo;
const sz = L["default-size"];
const bootMarkup = `<svg width="${sz}" height="${sz}" viewBox="${L.viewbox}"><polyline points="${L.points}" fill="none" stroke="${b.orange}" stroke-width="${L.stroke}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${L["dot-x"]}" cy="${L["dot-y"]}" r="${L["dot-radius"]}" fill="${b.chalk}"/></svg><span style="font-size:${sz * L["wordmark-ratio"]}px;color:${b.chalk}">MOTO<span style="color:${b.orange}">TRACK</span></span>`;
const bootCss = `#${BOOT_PLACEHOLDER_ID}{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;gap:${sz * L["gap-ratio"]}px;background:${b.asphalt};font-family:${tokens.fontFamily.serif.join(",")},system-ui,sans-serif;font-weight:700;transition:opacity ${STARTUP_EXIT_MS}ms ease-in}@media (prefers-reduced-motion:reduce){#${BOOT_PLACEHOLDER_ID}{transition:none}}`;

/** Static web document only. Native identifiers and routing stay unchanged. */
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return <html {...htmlAttributes} lang="en">
    <head>
      {headNodes}
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>MotoTrack — Every ride counts</title>
      <meta name="description" content="Record motorcycle rides, share with your crew, find riding events, and keep your garage. Every ride counts, whatever the pace." />
      <meta name="theme-color" content="#000000" />
      <meta property="og:title" content="MotoTrack — Every ride counts" />
      <meta property="og:description" content="Your rides. Your crew. Your garage. A rider-first motorcycle ride log." />
      <meta property="og:type" content="website" />
      <meta property="og:image" content="/icon-512.png" />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/manifest.json" />
      <ScrollViewStyleReset />
      <style dangerouslySetInnerHTML={{ __html: `html,body{background:${tokens.color.dark.background};color:${tokens.color.dark.foreground}}:is(button,a,input,textarea,select,summary,[tabindex]):focus-visible{outline:${tokens.foundation.component["focus-width"]} solid ${tokens.color.dark.ring}!important;outline-offset:${tokens.foundation.component["focus-offset"]}!important}${bootCss}` }} />
    </head>
    <body {...bodyAttributes}>{children}
      {/* Static boot placeholder outside the app root; removed by components/startup once React's branded view lays out. */}
      <div id={BOOT_PLACEHOLDER_ID} aria-hidden="true" dangerouslySetInnerHTML={{ __html: bootMarkup }} />
      <script src="/register-sw.js" defer />
      {bodyNodes}</body>
  </html>;
}
