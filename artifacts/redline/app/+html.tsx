import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";
import tokens from "@workspace/mototrack-ui/tokens";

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
      <meta name="theme-color" content={tokens.color.dark.background} />
      <meta property="og:title" content="MotoTrack — Every ride counts" />
      <meta property="og:description" content="Your rides. Your crew. Your garage. A rider-first motorcycle ride log." />
      <meta property="og:type" content="website" />
      <meta property="og:image" content="/icon-512.png" />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <ScrollViewStyleReset />
      <style dangerouslySetInnerHTML={{ __html: `html,body{background:${tokens.color.dark.background};color:${tokens.color.dark.foreground}}:is(button,a,input,textarea,select,summary,[tabindex]):focus-visible{outline:${tokens.foundation.component["focus-width"]} solid ${tokens.color.dark.ring}!important;outline-offset:${tokens.foundation.component["focus-offset"]}!important}` }} />
    </head>
    <body {...bodyAttributes}>{children}{bodyNodes}</body>
  </html>;
}
