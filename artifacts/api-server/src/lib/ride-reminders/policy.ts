import { randomInt } from "node:crypto";

export const INACTIVITY_HOURS = 420; // 2.5 weeks / 17.5 elapsed days
export const INACTIVITY_MS = INACTIVITY_HOURS * 60 * 60 * 1000;
export const inactivityMessages = [
  "A little time on two wheels can make a good day. Record a ride when you're ready.",
  "Your next ride doesn't need to be a long one. A familiar loop counts, too.",
  "Bike ready, weather right? Make some time for a ride at your own pace.",
  "A coffee stop or a quiet afternoon loop: your next ride is yours to choose.",
  "It's been a little while. When conditions are good, take the bike out and record the ride.",
  "No targets to chase. Just you, your bike, and a ride when it suits you.",
  "Have a route in mind? Give yourself some time to enjoy it and record the ride.",
  "A short ride can be a welcome break. Head out when it feels right.",
] as const;
export const summerMessages = [
  "June is here. Check your bike, choose a good day, and start your summer riding.",
  "Hello, summer. There's no rush: ease into your next ride and enjoy the time outside.",
  "Longer days leave a little more room for a ride. Record your first summer outing.",
  "Start the summer with a bike check and a ride that feels right for you.",
  "A new riding season, at your pace. Pick a safe day to get out on two wheels.",
  "Summer rides are back on the calendar. Where would you like to go first?",
  "Make room for a relaxed ride this June. Your next recording is ready when you are.",
  "Here's to good weather and time on the bike. Welcome summer with a ride of your own.",
] as const;
export function calendar(now: Date) {
  const day = now.toISOString().slice(0, 10);
  return {
    day,
    winter: [11, 0, 1].includes(now.getUTCMonth()),
    kickoff: now.getUTCMonth() === 5 && now.getUTCDate() === 1,
    dayEnd: new Date(`${day}T00:00:00.000Z`).getTime() + 86400000,
  };
}
export function due(now: Date, baseline: Date | null) {
  return !!baseline && now.getTime() - baseline.getTime() >= INACTIVITY_MS;
}
export function chooseMessage(kind: "inactivity" | "summer", previous: number | null, choose = randomInt) {
  const bank = kind === "summer" ? summerMessages : inactivityMessages;
  const available = bank.map((_, i) => i).filter(i => i !== previous);
  const index = available[choose(available.length)];
  return { index, message: bank[index] };
}
