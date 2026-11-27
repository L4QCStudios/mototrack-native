import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import React, { useRef, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { Message } from '@workspace/mototrack-ui/components/native/alert';
import { Button } from '@workspace/mototrack-ui/components/native/button';
import { Panel } from '@workspace/mototrack-ui/components/native/card';
import { success, tap } from '@workspace/mototrack-ui/components/native/haptics';
import { Field } from '@workspace/mototrack-ui/components/native/input';
import { C, M, T, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Body, Caps, Mono } from '@workspace/mototrack-ui/components/native/typography';
import { extractCode, qrUrl, shareLink } from '@/lib/geo';
import type { Rider } from '@/lib/types';


export function FriendQrCard({ rider, compact }: { rider: Rider; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const link = shareLink(rider.friend_code);
  const copy = async () => {
    await Clipboard.setStringAsync(link).catch(() => {});
    success(); setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  const share = async () => {
    tap();
    try { await Share.share({ title: 'Ride with me on MotoTrack', message: 'Add me to your crew on MotoTrack: ' + link, url: link }); }
    catch { await copy(); }
  };
  const size = compact ? 120 : 220;
  return (
    <Panel glow style={{ gap: space['4'], alignItems: compact ? 'stretch' : 'center' }}>
      <View style={{ flexDirection: compact ? 'row' : 'column', alignItems: 'center', gap: space['4'] }}>
        <View style={{ padding: space['3'], backgroundColor: C.asphalt, borderWidth: M.border, borderColor: C.orange }}>
          <Image source={{ uri: qrUrl(link, 320, C.orange) }} style={{ width: size, height: size }} contentFit="contain" />
        </View>
        <View style={{ flex: compact ? 1 : undefined, alignItems: compact ? 'flex-start' : 'center', gap: space['2'] }}>
          <Caps>Your rider code</Caps>
          <Mono accent size={compact ? T.h2.size : T['stat-medium']}>{rider.friend_code}</Mono>
          <Body muted style={{ textAlign: compact ? 'left' : 'center' }}>
            {compact ? 'Have a rider scan this to add you instantly.' : 'A rider scans this with their camera to add you — no typing needed.'}
          </Body>
        </View>
      </View>
      {!compact && (
        <View style={{ flexDirection: 'row', gap: space['3'], alignSelf: 'stretch' }}>
          <Button label={copied ? 'Copied' : 'Copy link'} icon={copied ? 'check' : 'copy'} variant="outline" onPress={copy} style={{ flex: 1 }} testID="copy-link" />
          <Button label="Share" icon="share" variant="soft" onPress={share} style={{ flex: 1 }} testID="share-link" />
        </View>
      )}
    </Panel>
  );
}

export function ScanSheet({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const [perm, requestPerm] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const lock = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const done = (raw: string) => {
    if (lock.current) return;
    lock.current = true;
    success();
    onCode(extractCode(raw));
    onClose();
    setTimeout(() => { lock.current = false; }, 1200);
  };
  const ask = async () => {
    const r = await requestPerm();
    if (!r.granted) setErr(r.canAskAgain ? 'Camera access was declined.' : 'Camera access is blocked — enable it in Settings, or type the code below.');
  };
  return (
    <Sheet open={open} onClose={onClose} title="Scan a code" eyebrow="Crew">
      {Platform.OS === 'web' ? (
        <Message tone="warn" text="This browser can't scan QR codes — type the rider's code below." />
      ) : !perm?.granted ? (
        <Panel style={{ gap: space['3'], alignItems: 'center', paddingVertical: space['8'] }}>
          <Feather name="camera" size={M.icon} color={C.orange} />
          <Body muted style={{ textAlign: 'center' }}>Point your camera at a rider's MotoTrack QR to add them instantly.</Body>
          <Button label="Enable camera" icon="camera" onPress={ask} testID="enable-camera" />
        </Panel>
      ) : open ? (
        <View style={{ height: M.mapHeight * 2, overflow: 'hidden', borderWidth: M.border, borderColor: C.orange }}>
          <CameraView style={{ flex: 1 }} facing="back" mode="picture" mute barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => done(r.data)} />
          <View pointerEvents="none" style={{ position: 'absolute', left: '18%', right: '18%', top: '15%', bottom: '15%', borderWidth: M.focus, borderColor: C.orange }} />
          <Text style={[s.caps, { position: 'absolute', bottom: space['2'], alignSelf: 'center', color: C.orange }]}>Scanning…</Text>
        </View>
      ) : null}
      <Message text={err} />
      <Field label="Or type the code" value={manual} onChangeText={setManual} placeholder="RDL-XXXX" autoCapitalize="characters" testID="scan-manual" />
      <Button label="Add" icon="user-plus" disabled={!manual.trim()} onPress={() => done(manual)} />
    </Sheet>
  );
}
