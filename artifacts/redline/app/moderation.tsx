import { useQueryClient } from '@tanstack/react-query';
import {
  getGetCommunityModerationAccessQueryKey, getGetCommunityReportsQueryKey, getGetRedlineDataQueryKey, getGetRideSocialQueryKey,
  useGetCommunityReports, useReviewCommunityReport, type CommunityReport, type CommunityReportDecisionAction,
} from '@workspace/api-client-react';
import * as Crypto from 'expo-crypto';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Alert, Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { EmptyState } from '@workspace/mototrack-ui/components/native/empty-state';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { ScreenTop, SignInCTA, content } from '@/components/ui';
import { useModerationAccess } from '@/components/community';
import { errMsg } from '@/lib/data';
import { when } from '@/components/social';
import { ContentReviewQueue } from '@/components/content-review';

const ACTION_LABEL: Record<CommunityReportDecisionAction, string> = { restrict: 'Restrict rider', restore: 'Restore sharing', dismiss: 'Dismiss report' };
const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;

function ReportCard({ r }: { r: CommunityReport }) {
  const qc = useQueryClient();
  const m = useReviewCommunityReport();
  const mutate = useRef(m.mutateAsync);
  mutate.current = m.mutateAsync;
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // One stable key per attempted decision; kept across retries, cleared only after success or a changed decision.
  const attempt = useRef<{ action: CommunityReportDecisionAction; reason: string; key: string } | null>(null);
  const open = r.status === 'open';

  const decide = async (action: CommunityReportDecisionAction) => {
    if (busy) return;
    const text = reason.trim();
    if (!text) { setErr('Write a reason for this decision.'); warn(); return; }
    if (!attempt.current || attempt.current.action !== action || attempt.current.reason !== text) {
      attempt.current = { action, reason: text, key: Crypto.randomUUID() };
    }
    setBusy(true); setErr(null); setDone(null);
    try {
      await mutate.current({ reportId: r.id, data: { action, reason: text, version: r.review_version, request_key: attempt.current.key } });
      attempt.current = null;
      success(); setReason(''); setDone(ACTION_LABEL[action] + ' recorded.');
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetCommunityReportsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetCommunityModerationAccessQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRedlineDataQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetRideSocialQueryKey() }),
        qc.invalidateQueries({ queryKey: ['regional-events'] }),
        qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0] ?? '').startsWith('/api/redline/social/') }),
      ]);
    } catch (e) {
      warn();
      const st = statusOf(e);
      setErr(st === 409 ? 'This report changed since you opened it. Refresh the queue before deciding again.'
        : st === 403 ? 'This account can no longer review reports.'
        : errMsg(e, 'Decision not recorded. Retry when ready.'));
    } finally { setBusy(false); }
  };

  return (
    <Panel style={{ gap: space['3'] }} testID={'report-' + r.id}>
      <View style={[s.row, { justifyContent: 'space-between', gap: space['2'] }]}>
        <Caps>Reported {when(r.created_at)}</Caps>
        <View style={[s.row, { gap: space['2'] }]}>
          {r.restricted ? <Chip small variant="warning" label="Restricted" /> : null}
          <Chip small variant={open ? 'live' : 'neutral'} label={open ? 'Open' : 'Closed'} />
        </View>
      </View>
      <Body>{r.reason}</Body>
      {r.previews.length ? r.previews.map((p) => (
        <View key={p.entity + p.id} style={{ gap: space['1'] }}>
          <Caps>Shared {p.entity}</Caps>
          <Body muted>{p.text}</Body>
        </View>
      )) : <Body muted>No shared content preview is available.</Body>}
      {open || r.restricted ? <>
        {!open ? <Body muted>This report is closed, but the rider is still restricted. You can restore their sharing access.</Body> : null}
        <Alert variant="warning" title="What these decisions do">
          {'Restrict hides this rider from other accounts. It does not delete their rides or their account. Restore gives back sharing access, still subject to their other privacy settings. Dismiss closes the report without changes.'}
        </Alert>
        <Field label="Reason (required)" value={reason} onChangeText={setReason} multiline maxLength={2000} editable={!busy}
          placeholder="Why you made this decision" testID={'report-reason-' + r.id} />
        <Message text={err} />
        <View style={{ gap: space['2'] }}>
          {r.restricted
            ? <Button label={ACTION_LABEL.restore} icon="rotate-ccw" variant="outline" onPress={() => decide('restore')} loading={busy && attempt.current?.action === 'restore'} disabled={busy || !reason.trim()} testID={'restore-' + r.id} />
            : open ? <Button label={ACTION_LABEL.restrict} icon="eye-off" variant="danger" onPress={() => decide('restrict')} loading={busy && attempt.current?.action === 'restrict'} disabled={busy || !reason.trim()} testID={'restrict-' + r.id} /> : null}
          {open ? <Button label={ACTION_LABEL.dismiss} icon="x" variant="ghost" onPress={() => decide('dismiss')} loading={busy && attempt.current?.action === 'dismiss'} disabled={busy || !reason.trim()} testID={'dismiss-' + r.id} /> : null}
        </View>
      </> : <Message text={err} />}
      {done ? <Message tone="ok" text={done} /> : null}
    </Panel>
  );
}

function Queue() {
  const [page, setPage] = useState(1);
  const q = useGetCommunityReports({ page }, { query: { queryKey: getGetCommunityReportsQueryKey({ page }), retry: false } });
  if (q.isLoading) return <View style={{ gap: space['3'] }}><Skeleton /><Skeleton /><Skeleton /></View>;
  if (q.isError) {
    if (statusOf(q.error) === 403) return <EmptyState icon="lock" title="Not available" description="This account cannot review rider reports." />;
    return <Alert variant="danger" title="Could not load reports" actionLabel="Retry" onAction={() => { void q.refetch(); }} actionLoading={q.isFetching}>{errMsg(q.error, 'Check your connection and retry.')}</Alert>;
  }
  const reports = q.data?.reports ?? [];
  return (
    <View style={{ gap: space['3'] }}>
      {reports.length === 0 ? <EmptyState icon="inbox" title={page === 1 ? 'No reports' : 'No more reports'} description="Rider reports appear here for review." />
        : reports.map((r) => <ReportCard key={r.id + ':' + r.review_version} r={r} />)}
      <View style={{ flexDirection: 'row', gap: space['3'] }}>
        <Button label="Previous" icon="chevron-left" variant="outline" size="sm" disabled={page <= 1 || q.isFetching} onPress={() => setPage((p) => Math.max(1, p - 1))} style={{ flex: 1 }} testID="reports-prev" />
        <Button label="Next" icon="chevron-right" variant="outline" size="sm" disabled={!q.data?.has_more || q.isFetching} onPress={() => setPage((p) => p + 1)} style={{ flex: 1 }} testID="reports-next" />
      </View>
      <Caps>Page {page}</Caps>
    </View>
  );
}

export default function Moderation() {
  const access = useModerationAccess();
  const { isLoading, authorized } = access;
  return (
    <View style={s.screen}>
      <ScreenTop back backLabel="Profile" />
      <KeyboardAwareScrollViewCompat contentContainerStyle={content} bottomOffset={space['8']}>
        <PageHeader eyebrow="Community" title="Rider reports" description="Reports are reviewed by the app owner as availability permits. There is no guaranteed response time." />
        <Body muted>Previews show only the shared text that was reported. Reporter identities, contact details and private GPS are never shown here.</Body>
        {isLoading ? <View style={{ gap: space['3'] }}><Skeleton /><Skeleton /></View>
          : access.isError ? <Alert variant="danger" title="Could not check access" actionLabel="Retry" onAction={access.refetch}>Check your connection and retry.</Alert>
          : !access.signedIn ? <SignInCTA text="Sign in to continue" />
          : !authorized ? <AccessDenied />
          : <>
            <Caps>Held shared content</Caps>
            <ContentReviewQueue />
            <Caps>Rider reports</Caps>
            <Queue />
          </>}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

function AccessDenied() {
  return <EmptyState icon="lock" title="Not available" description="This account cannot review rider reports." />;
}
