import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getGetLeaderboardQueryKey, useGetLeaderboard, useUpdateLeaderboardPreference, type UsageLeaderboard as Board } from '@workspace/api-client-react';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { LoadingBlock } from '@workspace/mototrack-ui/components/native/loading';
import { Body, Caps, Heading, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { space, s, T } from '@workspace/mototrack-ui/components/native/theme';
import { success, warn } from '@workspace/mototrack-ui/components/native/haptics';
import { Avatar } from '@/components/ui';
import { errMsg, useRedline } from '@/lib/data';

export function UsageLeaderboard() {
  const st = useRedline(), focused = useIsFocused(), qc = useQueryClient();
  const [category, setCategory] = useState<'rides' | 'events'>('rides');
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const [rules, setRules] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const params = { category, period };
  const key = [...getGetLeaderboardQueryKey(params), st.uid ?? ''];
  const request = { headers: { 'X-Leaderboard-Account': st.uid ?? '' } };
  const q = useGetLeaderboard(params, { query: { queryKey: key, enabled: !!st.uid && focused && expanded, staleTime: 0 }, request });
  const mutation = useUpdateLeaderboardPreference({ request });
  const membership = q.data?.membership;
  const join = async () => {
    if (!membership) return;
    setError(null);
    try {
      const saved = await mutation.mutateAsync({ data: { opt_in: !membership.opt_in } });
      // Consent is saved even if the following refresh loses connectivity.
      qc.setQueriesData<Board>({ queryKey: getGetLeaderboardQueryKey(), predicate: query => query.queryKey.at(-1) === st.uid }, old => old ? { ...old, membership: saved,
        self: { ...old.self, rank: saved.opt_in ? old.self.rank : null },
        entries: saved.opt_in ? old.entries : old.entries.filter(e => e.rider_id !== st.me?.id),
      } : old);
      await qc.invalidateQueries({ queryKey: getGetLeaderboardQueryKey(), predicate: query => query.queryKey.at(-1) === st.uid });
      success();
    } catch (e) { setError(errMsg(e, 'Could not save your leaderboard choice. Please try again.')); warn(); }
  };
  return <Panel style={{ gap: space['3'] }} testID="usage-leaderboard">
    <Caps>Across MotoTrack</Caps>
    <Heading level={3}>App leaderboard</Heading>
    <Body muted>Real participation. Never speed or racing.</Body>
    <Button label={expanded ? 'Hide rankings' : 'View rankings'} icon="award" variant="outline" onPress={() => setExpanded(!expanded)} testID="leaderboard-open" />
    {expanded ? <>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
      <Chip label="Recorded rides" active={category === 'rides'} onPress={() => setCategory('rides')} testID="leaderboard-rides" />
      <Chip label="Events led" active={category === 'events'} onPress={() => setCategory('events')} testID="leaderboard-events" />
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
      <Chip label="This month" active={period === 'month'} onPress={() => setPeriod('month')} testID="leaderboard-month" />
      <Chip label="All time" active={period === 'all'} onPress={() => setPeriod('all')} testID="leaderboard-all" />
    </View>
    {q.isLoading ? <LoadingBlock label="Loading rankings…" /> : null}
    {q.isError ? <Message text="Rankings could not be refreshed. Retry when connected." /> : null}
    <Message text={error} />
    {q.data ? <>
      {q.data.entries.map(entry => <View key={entry.rider_id} style={[s.row, { gap: space['3'] }]}
        accessible accessibilityLabel={`Rank ${entry.rank}, ${entry.display_name}, ${entry.count} ${category === 'rides' ? 'recorded rides' : 'events led'}`}
        testID={`leaderboard-entry-${entry.rider_id}`}>
        <Mono accent size={T.label.size}>#{entry.rank}</Mono>
        <Avatar name={entry.display_name} url={entry.avatar_url ?? undefined} />
        <View style={{ flex: 1 }}><Body numberOfLines={1}>{entry.display_name}</Body></View>
        <Mono size={T.label.size}>{entry.count}</Mono>
      </View>)}
      {!q.data.entries.length ? <Body muted>No verified {category === 'rides' ? 'rides' : 'events led'} on this board yet.</Body> : null}
      <Body>Your {category === 'rides' ? 'qualifying rides' : 'verified events led'}: {q.data.self.count}
        {q.data.self.rank ? ` · Rank #${q.data.self.rank}` : ' · Not ranked'}</Body>
      {category === 'events' && q.data.pending_verification ? <Body muted>Event recordings are being checked. Refresh again shortly.</Body> : null}
      {!membership?.opt_in ? <Body muted>Joining shares your display name, avatar and earned counts app-wide. This leaderboard never shows GPS, routes or speeds.</Body> :
        <Body muted>{membership.eligibility === 'ready' ? 'You’re included in public usage rankings. Leave at any time.' : 'Your profile is not currently eligible for public rankings. You can leave below.'}</Body>}
      {membership?.opt_in || membership?.eligibility === 'ready' ? <Button label={membership.opt_in ? 'Leave leaderboard' : 'Join leaderboard'}
        icon="award" variant={membership.opt_in ? 'outline' : 'primary'} loading={mutation.isPending} onPress={() => { void join(); }} testID="leaderboard-consent" /> :
        membership?.eligibility === 'age_required' ? <Button label="Set age in Privacy" variant="outline" onPress={() => router.push('/privacy')} testID="leaderboard-age" /> :
          <Body muted>Public leaderboards are available to adults only.</Body>}
    </> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
      <Button label="How credit works" variant="ghost" size="sm" onPress={() => setRules(!rules)} testID="leaderboard-rules" />
      <Button label="Refresh" icon="refresh-cw" variant="ghost" size="sm" loading={q.isFetching} onPress={() => { void q.refetch(); }} testID="leaderboard-refresh" />
    </View>
    {rules ? <View style={{ gap: space['2'] }}>
      <Body muted>Rides need saved GPS meeting the existing minimums: 0.5 mile, two minutes and a 5 mph average. Faster riding earns nothing extra. Duplicate and overlapping recordings count once.</Body>
      <Body muted>An event needs start/end times and must finish. Its organizer and another rider who RSVP’d before recording must save qualifying event-linked rides, with at least two minutes riding together during the event. Creating or joining an event alone earns nothing.</Body>
      <Body muted>Overlapping event claims count once. Deleted or changed evidence can remove credit. Older events without verifiable recordings do not count.</Body>
      <Body muted>Monthly rankings follow the UTC calendar. Equal counts share a rank. Free and Pro use the same scoring rules; there are no paid score boosts.</Body>
    </View> : null}
    </> : null}
  </Panel>;
}
