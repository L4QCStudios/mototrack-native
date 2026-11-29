import React, { useState } from 'react';
import { View } from 'react-native';
import { LANGUAGES } from '@workspace/i18n';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Chip } from '@workspace/mototrack-ui/components/native/chip';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Body, Caps } from '@workspace/mototrack-ui/components/native/typography';
import { space } from '@workspace/mototrack-ui/components/native/theme';
import { useLocalization } from '@/lib/localization/provider';
import { languageAvailable, useLocaleSnapshot } from '@/lib/localization/runtime';

export function LanguageSettings() {
  const settings = useLocalization();
  const locale = useLocaleSnapshot();
  const [expanded, setExpanded] = useState(false);
  const selected = LANGUAGES.find(x => x.code === locale.language)!;
  return <Panel style={{ gap: space['3'] }}>
    <Caps>Language and region</Caps>
    <Body muted>Your language choice follows your account. Event locations and timezones do not change.</Body>
    <Button label={selected.nativeName} variant="neutral" icon="globe" onPress={() => setExpanded(value => !value)} testID="choose-language" />
    {expanded ? <View style={{ gap: space['2'] }}>
      <Button label="Use phone language" variant={settings.preferences.language === 'auto' ? 'primary' : 'neutral'}
        disabled={settings.busy} onPress={() => { void settings.save({ ...settings.preferences, language: 'auto' }); }} testID="language-auto" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
        {LANGUAGES.filter(item => languageAvailable(item.code)).map(item => <Chip key={item.code}
          label={item.nativeName} active={settings.preferences.language === item.code} disabled={settings.busy}
          onPress={() => { void settings.save({ ...settings.preferences, language: item.code }); }}
          testID={`language-${item.code}`} />)}
      </View>
      <Body muted>Riders’ names, posts and event titles stay in their original language.</Body>
    </View> : null}
    <Caps>Distance units</Caps>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space['2'] }}>
      <Chip label="Use phone units" active={settings.preferences.units === 'auto'} disabled={settings.busy}
        onPress={() => { void settings.save({ ...settings.preferences, units: 'auto' }); }} testID="units-auto" />
      <Chip label="Miles" active={settings.preferences.units === 'imperial'} disabled={settings.busy}
        onPress={() => { void settings.save({ ...settings.preferences, units: 'imperial' }); }} testID="units-imperial" />
      <Chip label="Kilometres" active={settings.preferences.units === 'metric'} disabled={settings.busy}
        onPress={() => { void settings.save({ ...settings.preferences, units: 'metric' }); }} testID="units-metric" />
    </View>
    <Message text={settings.error} />
  </Panel>;
}
