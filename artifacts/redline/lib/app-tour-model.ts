import type { AppTourState } from '@workspace/api-client-react';
import type { TourRoute } from './tour-content';

export const TOUR_ROUTES: readonly TourRoute[] = ['/', '/record', '/feed', '/events', '/garage', '/profile'];
export type TourReadiness = {
  authenticated: boolean; startup: boolean; navigation: boolean; accountData: boolean;
  recordingReady: boolean; hasDraft: boolean; recordingBusy: boolean;
  overlay: boolean; foreground: boolean; pathname: string;
};
export function tourReady(r: TourReadiness) {
  return r.authenticated && r.startup && r.navigation && r.accountData &&
    r.recordingReady && !r.hasDraft && !r.recordingBusy && !r.overlay &&
    r.foreground && TOUR_ROUTES.includes(r.pathname as TourRoute);
}
export function automaticTour(state: AppTourState | undefined, owner: string | null, dismissed: boolean) {
  return !!owner && state?.owner_id === owner && state.version === 1 && state.status === 'pending' && !dismissed;
}
