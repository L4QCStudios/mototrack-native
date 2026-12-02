import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { space } from '@workspace/mototrack-ui/components/native/theme';
import { APPLE_EULA_URL, legalDocumentUrl, type LegalDocumentSlug } from '@/lib/legal-links';
import { tr } from '@/lib/localization/runtime';

/** Public, state-preserving links: available before sign-in as well as in settings. */
export function LegalLinks({ testIDPrefix = 'legal' }: { testIDPrefix?: string }) {
  const [failed, setFailed] = useState(false);
  const open = async (document: LegalDocumentSlug | 'eula') => {
    setFailed(false);
    try {
      const origin = Platform.OS === 'web' ? window.location.origin :
        process.env.EXPO_PUBLIC_DOMAIN ? 'https://' + process.env.EXPO_PUBLIC_DOMAIN : '';
      await Linking.openURL(document === 'eula' ? APPLE_EULA_URL : legalDocumentUrl(document, origin));
    } catch { setFailed(true); }
  };
  return <Panel style={{ gap: space['2'] }} testID={testIDPrefix + '-links'}>
    <Caps>Legal & support</Caps>
    <Body muted>Documents are currently in English.</Body>
    <Button label="Privacy Policy" icon="shield" variant="ghost" onPress={() => { void open('privacy'); }} testID={testIDPrefix + '-privacy'} />
    <Button label="Terms of Use" icon="file-text" variant="ghost" onPress={() => { void open('terms'); }} testID={testIDPrefix + '-terms'} />
    <Button label="Support" icon="help-circle" variant="ghost" onPress={() => { void open('support'); }} testID={testIDPrefix + '-support'} />
    <Button label="Apple standard EULA" icon="external-link" variant="ghost" onPress={() => { void open('eula'); }} testID={testIDPrefix + '-apple-eula'} />
    <Message text={failed ? tr('Unable to open this link. Please try again.') : null} />
  </Panel>;
}
