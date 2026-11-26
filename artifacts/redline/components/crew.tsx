import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import React, { useRef, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { Body, Button, Caps, Field, Message, Mono, Panel, s, success, tap } from '@/components/ui';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { extractCode, qrUrl, shareLink } from '@/lib/geo';
import type { Rider } from '@/lib/types';

const C = colors.dark;

export function FriendQrCard({ rider, compact }: { rider: Rider; compact?: boolean }) {
  const t = useColors();
  const [copied, setCopied] = useState(false);
  const link = shareLink(rider.friend_code);
  const copy = async () => {
    await Clipboard.setStringAsync(link).catch(() => {});
    success(); setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  const share = async () => {
    tap();
    try { await Share.share({ title: 'Ride with me on Redline', message: 'Add me to your crew on Redline: ' + link, url: link }); }
    catch { await copy(); }
  };
  const size = compact ? 120 : 220;
  return (
    <Panel glow style={{ gap: 14, alignItems: compact ? 'stretch' : 'center' }}>
      <View style={{ flexDirection: compact ? 'row' : 'column', alignItems: 'center', gap: 16 }}>
        <View style={{ padding: 10, backgroundColor: C.background, borderWidth: 1, borderColor: t.primary + '55' }}>
          <Image source={{ uri: qrUrl(link, 320, t.primary) }} style={{ width: size, height: size }} contentFit="contain" />
        </View>
        <View style={{ flex: compact ? 1 : undefined, alignItems: compact ? 'flex-start' : 'center', gap: 6 }}>
          <Caps>Your rider code</Caps>
          <Mono accent size={compact ? 22 : 28}>{rider.friend_code}</Mono>
          <Body muted style={{ textAlign: compact ? 'left' : 'center', fontSize: 13 }}>
            {compact ? 'Have a rider scan this to add you instantly.' : 'A rider scans this with their camera to add you — no typing needed.'}
          </Body>
        </View>
      </View>
      {!compact && (
        <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
          <Button label={copied ? 'Copied' : 'Copy link'} icon={copied ? 'check' : 'copy'} variant="outline" onPress={copy} style={{ flex: 1 }} testID="copy-link" />
          <Button label="Share" icon="share" variant="soft" onPress={share} style={{ flex: 1 }} testID="share-link" />
        </View>
      )}
    </Panel>
  );
}

export function ScanSheet({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const t = useColors();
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
        <Panel style={{ gap: 12, alignItems: 'center', paddingVertical: 28 }}>
          <Feather name="camera" size={28} color={t.primary} />
          <Body muted style={{ textAlign: 'center' }}>Point your camera at a rider's Redline QR to add them instantly.</Body>
          <Button label="Enable camera" icon="camera" onPress={ask} testID="enable-camera" />
        </Panel>
      ) : open ? (
        <View style={{ height: 320, overflow: 'hidden', borderWidth: 1, borderColor: t.primary }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => done(r.data)} />
          <View pointerEvents="none" style={{ position: 'absolute', left: '18%', right: '18%', top: '15%', bottom: '15%', borderWidth: 2, borderColor: t.primary }} />
          <Text style={[s.caps, { position: 'absolute', bottom: 10, alignSelf: 'center', color: t.primary }]}>Scanning…</Text>
        </View>
      ) : null}
      <Message text={err} />
      <Field label="Or type the code" value={manual} onChangeText={setManual} placeholder="RDL-XXXX" autoCapitalize="characters" testID="scan-manual" />
      <Button label="Add" icon="user-plus" disabled={!manual.trim()} onPress={() => done(manual)} />
    </Sheet>
  );
}
