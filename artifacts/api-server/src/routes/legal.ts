import { Router, type IRouter } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import { GetMotoTrackLegalDocumentParams, GetMotoTrackLegalDocumentResponse } from "@workspace/api-zod";
import { legalDocuments } from "../lib/legal/content";
import { getLegalConfig } from "../lib/legal/config";
import { renderLegalPage } from "../lib/legal/render";

const legal: IRouter = Router();
legal.get("/:document", (req, res): void => {
  const params = GetMotoTrackLegalDocumentParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).type("text/plain").send("Document not found.");
    return;
  }
  // Orval represents non-JSON HTML responses as unknown; retain explicit string validation.
  const html = z.string().parse(GetMotoTrackLegalDocumentResponse.parse(
    renderLegalPage(legalDocuments[params.data.document], getLegalConfig()),
  ));
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)]
    .map(match => `'sha256-${createHash("sha256").update(match[1]).digest("base64")}'`);
  res.set({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": `default-src 'none'; style-src ${styles.join(" ") || "'none'"}; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://replit.com https://*.replit.dev`,
  }).type("html").send(html);
});
export default legal;
