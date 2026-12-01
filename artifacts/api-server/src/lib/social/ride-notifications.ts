import { interpolate, resolveLanguage } from "@workspace/i18n";
import { notify, type Sql } from "./store";
import type { Row } from "../redline-models";

// Notification bodies intentionally exclude ride titles, routes and comment text.
// Keep both messages available in every supported account language.
export const rideNotificationCopy: Record<string, readonly [string, string]> = {
  en: ["@{handle} cheered your ride.", "@{handle} commented on your ride."],
  es: ["@{handle} aplaudió tu ruta.", "@{handle} comentó tu ruta."],
  pt: ["@{handle} aplaudiu seu passeio.", "@{handle} comentou seu passeio."],
  fr: ["@{handle} a applaudi votre sortie.", "@{handle} a commenté votre sortie."],
  de: ["@{handle} hat deine Fahrt gefeiert.", "@{handle} hat deine Fahrt kommentiert."],
  it: ["@{handle} ha applaudito il tuo giro.", "@{handle} ha commentato il tuo giro."],
  nl: ["@{handle} heeft je rit toegejuicht.", "@{handle} heeft op je rit gereageerd."],
  pl: ["@{handle} polubił(a) Twój przejazd.", "@{handle} skomentował(a) Twój przejazd."],
  cs: ["@{handle} ocenil(a) tvou jízdu.", "@{handle} okomentoval(a) tvou jízdu."],
  ro: ["@{handle} ți-a apreciat tura.", "@{handle} a comentat la tura ta."],
  hu: ["@{handle} kedvelte a motorozásodat.", "@{handle} hozzászólt a motorozásodhoz."],
  el: ["Ο/Η @{handle} επιδοκίμασε τη διαδρομή σου.", "Ο/Η @{handle} σχολίασε τη διαδρομή σου."],
  sv: ["@{handle} hejade på din tur.", "@{handle} kommenterade din tur."],
  da: ["@{handle} heppede på din tur.", "@{handle} kommenterede din tur."],
  nb: ["@{handle} heiet på turen din.", "@{handle} kommenterte turen din."],
  fi: ["@{handle} tykkäsi ajostasi.", "@{handle} kommentoi ajoasi."],
  tr: ["@{handle} sürüşünü beğendi.", "@{handle} sürüşüne yorum yaptı."],
  ru: ["@{handle} оценил(а) вашу поездку.", "@{handle} прокомментировал(а) вашу поездку."],
  uk: ["@{handle} уподобав(-ла) вашу поїздку.", "@{handle} прокоментував(-ла) вашу поїздку."],
  ar: ["أعجب @{handle} بجولتك.", "علّق @{handle} على جولتك."],
  he: ["הרכיבה שלך קיבלה פרגון מ־@{handle}.", "נוספה תגובה מאת @{handle} לרכיבה שלך."],
  fa: ["@{handle} سواری شما را پسندید.", "@{handle} دربارهٔ سواری شما نظر داد."],
  hi: ["@{handle} ने आपकी राइड को सराहा।", "@{handle} ने आपकी राइड पर टिप्पणी की।"],
  bn: ["@{handle} আপনার রাইডের প্রশংসা করেছেন।", "@{handle} আপনার রাইডে মন্তব্য করেছেন।"],
  ur: ["@{handle} نے آپ کی رائیڈ کو سراہا۔", "@{handle} نے آپ کی رائیڈ پر تبصرہ کیا۔"],
  id: ["@{handle} menyukai perjalananmu.", "@{handle} mengomentari perjalananmu."],
  ms: ["@{handle} menyukai tunggangan anda.", "@{handle} mengulas tunggangan anda."],
  th: ["@{handle} ชื่นชอบการขี่ของคุณ", "@{handle} แสดงความคิดเห็นเกี่ยวกับการขี่ของคุณ"],
  vi: ["@{handle} đã cổ vũ chuyến đi của bạn.", "@{handle} đã bình luận về chuyến đi của bạn."],
  ja: ["@{handle}さんがあなたのライドにエールを送りました。", "@{handle}さんがあなたのライドにコメントしました。"],
  ko: ["@{handle}님이 회원님의 라이딩을 응원했습니다.", "@{handle}님이 회원님의 라이딩에 댓글을 남겼습니다."],
  "zh-Hans": ["@{handle} 为你的骑行点赞了。", "@{handle} 评论了你的骑行。"],
  "zh-Hant": ["@{handle} 為你的騎乘按讚了。", "@{handle} 評論了你的騎乘。"],
  fil: ["Nag-cheer si @{handle} sa ride mo.", "Nagkomento si @{handle} sa ride mo."],
  sw: ["@{handle} amefurahia safari yako.", "@{handle} ametoa maoni kuhusu safari yako."],
};

export async function queueRideNotification(c: Sql, entity: string, record: Row, owner: string, actor: Row) {
  if (owner === record.created_by_id) return;
  const recipient = (await c.query("SELECT language,locale FROM redline_users WHERE id=$1", [owner])).rows[0];
  if (!recipient) return;
  const language = resolveLanguage([recipient.language === "auto" ? recipient.locale : recipient.language ?? "en"]);
  const cheer = entity === "RideKudos";
  const kind = cheer ? "ride_cheer" : "ride_comment";
  const key = cheer ? `ride-cheer:${record.ride_id}:${record.created_by_id}` : `ride-comment:${record.id}`;
  const template = (rideNotificationCopy[language] ?? rideNotificationCopy.en!)[cheer ? 0 : 1];
  await notify(c, owner, record.created_by_id, kind,
    interpolate(template, { handle: actor.handle || actor.display_name || "rider" }), record.ride_id, key);
}

/** Shared read/dispatch preflight: never show removed reactions or deleted rides. */
export const liveRideNotificationSql = `(n.kind NOT IN ('ride_cheer','ride_comment') OR (
  n.push_state<>'cancelled' AND EXISTS(SELECT 1 FROM rides r WHERE r.id=n.target_id
    AND r.created_by_id=n.owner_id AND r.is_deleted=false)
  AND ((n.kind='ride_cheer' AND EXISTS(SELECT 1 FROM ride_kudos k
    WHERE k.ride_id=n.target_id AND k.created_by_id=n.actor_id))
    OR (n.kind='ride_comment' AND EXISTS(SELECT 1 FROM ride_comments c
      WHERE c.ride_id=n.target_id AND c.created_by_id=n.actor_id AND 'ride-comment:'||c.id=n.dedupe_key)))))`;

export function socialNotificationRoute(kind: string, target: string) {
  if (kind === "ride_cheer" || kind === "ride_comment") return `/rides/${target}`;
  if (kind === "group") return `/groups/${target}`;
  return `/riders/${target}`;
}
