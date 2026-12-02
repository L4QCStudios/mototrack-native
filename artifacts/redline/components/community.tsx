import { useAuth } from '@clerk/expo';
import { getGetCommunityModerationAccessQueryKey, useGetCommunityModerationAccess } from '@workspace/api-client-react';
import React from 'react';
import { Alert } from '@workspace/mototrack-ui/components/native/alert';

/** Generic disclosure for any flow that shares rider-written text or photos. Sends nothing by itself. */
export function CommunityScreeningNotice({ privateOption = true, testID }: { privateOption?: boolean; testID?: string }) {
  return (
    <Alert variant="info" title="Shared text and photos are screened automatically" testID={testID ?? 'community-screening-notice'}>
      {'Before other riders can see it, text and photos you share are checked by an automated safety screen run by OpenAI. GPS points, routes and private ride drafts are not sent. If something is flagged, or screening is unavailable, it will not be shared.' +
        (privateOption ? ' A ride that does not pass is still saved, privately, and held for review. If it is cleared you need to share it again yourself.' : ' You can see held items under Profile.')}
    </Alert>
  );
}

/** Server-owned moderation permission for the signed-in account. Never trusted for access itself. */
export function useModerationAccess() {
  const { isLoaded, userId } = useAuth();
  const q = useGetCommunityModerationAccess({ query: {
    queryKey: [...getGetCommunityModerationAccessQueryKey(), userId ?? 'guest'], enabled: isLoaded && !!userId, staleTime: 60000, retry: false,
  } });
  return { signedIn: !!userId, authorized: !!userId && q.data?.authorized === true, isLoading: !isLoaded || (!!userId && q.isLoading), isError: q.isError, refetch: () => { void q.refetch(); } };
}
