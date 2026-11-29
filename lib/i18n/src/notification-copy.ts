/** Stable app-owned templates; event titles and bike names remain untouched parameters. */
export const notificationCopy = {
  eventTitle: 'Your event is tomorrow',
  garageTitle: 'Garage service watch',
  summerTitle: 'Hello, riding season',
  inactivityTitle: 'Ready when you are',
  eventTimed: "You're going tomorrow: {title} at {time}. Open the event for details.",
  eventUntimed: "You're going tomorrow: {title}. Open the event for details.",
  oil: "{bike}: recorded mileage reached MotoTrack's oil service preset. Check Garage and your motorcycle's service guidance.",
  tire: "{bike}: recorded mileage reached MotoTrack's tire service preset. Check Garage and your motorcycle's service guidance.",
} as const;
