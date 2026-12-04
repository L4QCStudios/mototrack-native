export type TourRoute = '/' | '/record' | '/feed' | '/events' | '/garage' | '/profile';

export type TourStep = {
  id: string;
  section: string;
  title: string;
  body: string[];
  note: string;
  route: TourRoute;
};

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'home',
    section: 'Home',
    title: 'Your rides, at a glance',
    body: [
      'Home shows your recent rides and riding stats.',
      'Stats fill in once you have saved rides, so it may look quiet at first.',
    ],
    note: 'You do not need to make a test ride to explore the app.',
    route: '/',
  },
  {
    id: 'record',
    section: 'Record',
    title: 'Record a real ride',
    body: [
      'Tap Start ride when you are safely parked and ready. Review the location explainer and allow the permissions needed for recording.',
      'Points counts GPS location samples, not rewards, money, achievements or ride credits. More samples while stopped do not mean you have traveled farther.',
      'Keep tracking going with the phone locked by allowing background location. That needs an installed build on a supported device, and force-quitting the app can stop tracking.',
    ],
    note: 'Nobody sees where you are while you ride.',
    route: '/record',
  },
  {
    id: 'saving',
    section: 'Record',
    title: 'Finish, then save',
    body: [
      'Tap Finish to end the ride, add details if you like, then tap Save ride.',
      'Before saving, choose Public, Crew or Private visibility.',
      'A motorcycle is optional. Adding one to your garage lets you pick it, and your primary bike is selected for you.',
      'Saved rides are kept on this device first and sync while the app is open and connected.',
    ],
    note: 'Until you save or discard, your route stays on this device.',
    route: '/record',
  },
  {
    id: 'feed',
    section: 'Feed',
    title: 'Share on your terms',
    body: [
      'Switch between My rides, All riders and Crew in Feed.',
      'Public shares the route and photos with other riders. Crew shares with your accepted crew and you. Private is only you. Your other privacy settings still apply.',
      'Pending crew requests and follows do not grant crew access.',
      'Riders you pass is a separate choice in Privacy. It is off by default, adults only, and only works after a saved ride with real travel that matches another rider. Matches are never live and not guaranteed.',
    ],
    note: 'You can change who sees a ride later from its page.',
    route: '/feed',
  },
  {
    id: 'events',
    section: 'Events',
    title: 'Plan rides together',
    body: [
      'Create an event with a title and date, or browse events from other riders.',
      'Sign in to RSVP, and review the invited bike types and pace. Those labels describe the planned ride, not an automatic bike eligibility check.',
      'RSVP before linking a saved ride to an event you do not host. Join or confirm a group ride before linking your recording to it.',
    ],
    note: 'Planning a ride never shares your live location.',
    route: '/events',
  },
  {
    id: 'garage',
    section: 'Garage',
    title: 'Garage and profile',
    body: [
      'My Garage holds your motorcycles. Add one whenever you are ready.',
      'Your Profile is separate: rider details, Privacy, ride reminders and sign out live there.',
    ],
    note: 'You can replay this tour anytime from Profile.',
    route: '/garage',
  },
];
