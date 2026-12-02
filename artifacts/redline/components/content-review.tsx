import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetCommunityContentReviewsQueryKey, getGetRedlineDataQueryKey, getGetRideSocialQueryKey,
  useGetCommunityContentReviews, useReviewCommunityContent, type CommunityContentDecisionAction, type CommunityContentReview,
} from '@workspace/api-client-react';
import * as Crypto from 'expo-crypto';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { Alert, Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { C, M, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { MediaImage } from '@/components/media';
import { errMsg } from '@/lib/data';
import { isInternalMedia } from '@/lib/geo';
import { tr } from '@/lib/localization/runtime';

const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;
const STATE_LABEL: Record<string, string> = { held: 'Held for review', checking: 'Checking', rejected: 'Not approved', approved: 'Cleared' };
const stateLabel = (st: string) => tr(STATE_LABEL[st] ?? st);
const REASON_LABEL: Record<string, string> = {
  screening: 'Automatic check in progress', screening_unavailable: 'Automatic screening unavailable',
  screening_interrupted: 'Screening interrupted', upload_photo_in_app: 'Upload the photo inside MotoTrack',
  photo_unreadable: 'Choose a readable photo', photo_review_required: 'Photo needs human review',
  sexual: 'Explicit sexual content', hate: 'Hate', harassment: 'Harassment', threat: 'Threats',
  scam: 'Scams', illegal: 'Illegal content', private_information: 'Private information',
  uncertain: 'Needs human review', human_review: 'Reviewed by a moderator', clear: 'Cleared',
};
const reasonLabel = (reason: string) => tr(REASON_LABEL[reason] ?? 'Needs human review');

function useContentReviews(enabled = true) {
  const { isLoaded, userId } = useAuth();
  return useGetCommunityContentReviews({ query: {
    queryKey: [...getGetCommunityContentReviewsQueryKey(), userId ?? 'guest'], enabled: enabled && isLoaded && !!userId, retry: false,
  } });
}

function Photos({ paths }: { paths: string[] }) {
  return (
    <View style={{ gap: space['2'] }}>
      {paths.map((p, i) => isInternalMedia(p)
        ? <MediaImage key={p} uri={p} contentFit="contain" accessibilityLabel={'Submitted photo ' + (i + 1)}
            style={{ height: M.mapHeight, borderRadius: radii.card, backgroundColor: C.border }} />
        : <Message key={p} tone="warn" text={'Photo ' + (i + 1) + ' cannot be previewed here, so this submission cannot be approved.'} />)}
    </View>
  );
}

function ContentReviewCard({ r }: { r: CommunityContentReview }) {
  const qc = useQueryClient();
  const m = useReviewCommunityContent();
  const mutate = useRef(m.mutateAsync);
  mutate.current = m.mutateAsync;
  const [reason, setReason] = useState('');
  const [photosOk, setPhotosOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const attempt = useRef<{ action: CommunityContentDecisionAction; reason: string; key: string } | null>(null);
  const hasPhotos = r.photo_paths.length > 0;
  const unreadable = r.photo_paths.some((p) => !isInternalMedia(p));

  const decide = async (action: CommunityContentDecisionAction) => {
    if (busy) return;
    const text = reason.trim();
    if (!text) { setErr('Write a reason for this decision.'); warn(); return; }
    if (action === 'approve' && unreadable) { setErr('Photos that cannot be previewed cannot be approved.'); warn(); return; }
    if (action === 'approve' && hasPhotos && !photosOk) { setErr('Confirm you reviewed every photo before approving.'); warn(); return; }
    if (!attempt.current || attempt.current.action !== action || attempt.current.reason !== text) {
      attempt.current = { action, reason: text, key: Crypto.randomUUID() };
    }
    setBusy(true); setErr(null);
    try {
      await mutate.current({ reviewId: r.id, data: {
        action, reason: text, version: r.version, request_key: attempt.current.key,
        ...(action === 'approve' && hasPhotos ? { photos_reviewed: true } : {}),
      } });
      attempt.current = null;
      success();
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetCommunityContentReviewsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRideSocialQueryKey() }),
      ]);
    } catch (e) {
      warn();
      const st = statusOf(e);
      setErr(st === 409 ? 'This submission changed since it loaded. Refresh the list before deciding.'
        : st === 403 ? 'You cannot review this submission. Your own submissions must be reviewed by someone else.'
        : errMsg(e, 'Decision not recorded. Retry when ready.'));
    } finally { setBusy(false); }
  };

  return (
    <Panel style={{ gap: space['3'] }} testID={'content-review-' + r.id}>
      <View style={[s.row, { justifyContent: 'space-between', gap: space['2'] }]}>
        <Caps>Shared {r.entity}</Caps>
        <Chip small variant="warning" label={stateLabel(r.state)} />
      </View>
      <Body>{r.summary}</Body>
      <Body muted>Screening note: {reasonLabel(r.reason)}</Body>
      {hasPhotos ? <Photos paths={r.photo_paths} /> : null}
      <Alert variant="info" title="What approval does">
        {'Approval only lets the rider submit this same content again. It never publishes anything or changes who can see a ride.'}
      </Alert>
      <Field label="Reason (required)" value={reason} onChangeText={setReason} multiline maxLength={2000} editable={!busy}
        placeholder="Why you made this decision" testID={'content-reason-' + r.id} />
      {hasPhotos && !unreadable ? <Chip label={photosOk ? 'I reviewed every photo above' : 'Confirm I reviewed every photo'} active={photosOk}
        onPress={() => setPhotosOk((v) => !v)} disabled={busy} testID={'photos-reviewed-' + r.id} /> : null}
      <Message text={err} />
      <View style={{ gap: space['2'] }}>
        <Button label="Approve for resubmission" icon="check" variant="outline" onPress={() => decide('approve')}
          loading={busy && attempt.current?.action === 'approve'} disabled={busy || !reason.trim() || unreadable || (hasPhotos && !photosOk)} testID={'approve-' + r.id} />
        <Button label="Reject" icon="x" variant="danger" onPress={() => decide('reject')}
          loading={busy && attempt.current?.action === 'reject'} disabled={busy || !reason.trim()} testID={'reject-' + r.id} />
      </View>
    </Panel>
  );
}

/** Moderator queue: oldest held/checking submissions first; reviewed items drop out to reveal the next. */
export function ContentReviewQueue() {
  const q = useContentReviews();
  if (q.isLoading) return <View style={{ gap: space['3'] }}><Skeleton /><Skeleton /></View>;
  if (q.isError) return <Alert variant="danger" title="Could not load submissions" actionLabel="Retry" onAction={() => { void q.refetch(); }} actionLoading={q.isFetching}>{errMsg(q.error, 'Check your connection and retry.')}</Alert>;
  const list = q.data?.reviews ?? [];
  if (!list.length) return <EmptyState icon="check-circle" title="Nothing waiting" description="Held shared text and photos appear here, oldest first." />;
  return <View style={{ gap: space['3'] }}>{list.map((r) => <ContentReviewCard key={r.id + ':' + r.version} r={r} />)}</View>;
}

/** A rider's own held or rejected submissions, so flagged content is never silently lost. */
export function OwnContentReviewStatus() {
  const q = useContentReviews();
  if (q.isLoading) return null;
  if (q.isError) return (
    <Panel style={{ gap: space['3'] }}><Caps style={{ color: C.chalk }}>Shared content checks</Caps>
      <Message text="Could not load your content checks." /><Button size="sm" variant="outline" icon="refresh-cw" label="Retry" onPress={() => { void q.refetch(); }} /></Panel>
  );
  const list = q.data?.reviews ?? [];
  if (!list.length) return null;
  return (
    <Panel style={{ gap: space['3'] }} testID="own-content-reviews">
      <Caps style={{ color: C.chalk }}>Shared content checks</Caps>
      <Body muted>These were not shared with other riders. Reviews happen as availability permits. If one is cleared, you need to share it again yourself.</Body>
      {list.map((r) => (
        <View key={r.id} style={{ gap: space['1'] }}>
          <View style={[s.row, { justifyContent: 'space-between', gap: space['2'] }]}>
            <Caps>{r.entity}</Caps>
            <Chip small variant={r.state === 'rejected' ? 'warning' : 'neutral'} label={stateLabel(r.state)} />
          </View>
          <Body>{r.summary}</Body>
          {r.reason ? <Body muted>{reasonLabel(r.reason)}</Body> : null}
        </View>
      ))}
    </Panel>
  );
}

/** Ride detail warning when a ride was saved privately because its shared text or photos are under review. */
export function RideReviewHold({ reviewId }: { reviewId?: string | null }) {
  if (!reviewId) return null;
  return (
    <Alert variant="warning" title="Saved privately while it is reviewed" testID="ride-review-hold">
      {'Your ride is saved and only you can see it. Its shared text or photos did not pass the automatic check, so it is held for review. Nothing changes automatically: once cleared, choose who can see it again to share it.'}
    </Alert>
  );
}
