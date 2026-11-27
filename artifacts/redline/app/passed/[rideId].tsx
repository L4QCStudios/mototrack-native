import { getGetRideEncountersQueryKey, useGetRideEncounters } from '@workspace/api-client-react';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { FlatList, View } from 'react-native';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { PageHeader } from '@workspace/mototrack-ui/components/native/layout';
import { Skeleton } from '@workspace/mototrack-ui/components/native/loading';
import { s, space } from '@workspace/mototrack-ui/components/native/theme';
import { EncounterCard, useFollowToggle, useSocial } from '@/components/social';
import { ErrorState, ScreenTop, content } from '@/components/ui';

/** Post-save "Riders you passed". Skips straight to the ride when there is nobody to show. */
export default function PassedAfterSave() {
  const { rideId } = useLocalSearchParams<{ rideId: string }>();
  const id = String(rideId ?? '');
  const social = useSocial();
  const q = useGetRideEncounters(id, { query: { enabled: !!id && !!social.uid, queryKey: [...getGetRideEncountersQueryKey(id), social.uid ?? ''] } });
  const follow = useFollowToggle();
  const toSummary = () => router.replace({ pathname: '/rides/[rideId]', params: { rideId: id } });
  const empty = q.isSuccess && (q.data ?? []).length === 0;
  useEffect(() => { if (empty || (!social.isLoading && !social.uid)) router.replace({ pathname: '/rides/[rideId]', params: { rideId: id } }); }, [empty, social.isLoading, social.uid, id]);
  const list = [...(q.data ?? [])].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  return (
    <View style={s.screen}>
      <ScreenTop right={<Button size="sm" variant="ghost" label="Skip" icon="chevron-right" onPress={toSummary} testID="passed-skip" />} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        contentContainerStyle={content}
        ItemSeparatorComponent={() => <View style={{ height: space['3'] }} />}
        ListHeaderComponent={<View style={{ gap: space['3'], marginBottom: space['3'] }}>
          <PageHeader eyebrow="Ride saved" title="Riders you passed" description="Riders who chose to be found. Only a rough place and time, never their route. They are not told you saw them." />
          <Message text={follow.err} />
          {q.isLoading ? <><Skeleton h={140} /><Skeleton h={140} /></> : null}
          {q.isError ? <ErrorState onRetry={() => { void q.refetch(); }} error={q.error ?? undefined} /> : null}
        </View>}
        renderItem={({ item }) => <EncounterCard e={item} busy={follow.busy(item.rider.user_id)} onFollow={() => follow.toggle(item.rider.user_id, item.following)} />}
        ListFooterComponent={<View style={{ marginTop: space['4'] }}><Button label="See ride summary" icon="flag" onPress={toSummary} testID="passed-continue" /></View>}
      />
    </View>
  );
}
