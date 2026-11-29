import { Feather } from '@expo/vector-icons';
import { IconButton } from '@workspace/mototrack-ui/components/native/button';
import * as ImagePicker from 'expo-image-picker';
import { MediaImage } from '@/components/media';
import React, { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { tick } from '@workspace/mototrack-ui/components/native/haptics';
import { C, M, T, radii, s, space } from '@workspace/mototrack-ui/components/native/theme';
import { Caps, Heading } from '@workspace/mototrack-ui/components/native/typography';
import { useWrite } from '@/lib/data';
import { usePresentationBlocker } from '@/lib/presentation';
import { useLocaleSnapshot } from '@/lib/localization/runtime';


export function Sheet({ open, onClose, title, eyebrow, children }: { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode }) {
  const locale = useLocaleSnapshot();
  const insets = useSafeAreaInsets();
  const [presented, setPresented] = useState(false);
  usePresentationBlocker(open || (Platform.OS === 'ios' && presented));
  return (
    <Modal visible={open} onShow={() => setPresented(true)} onDismiss={() => setPresented(false)} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={onClose} transparent={false}>
      <View style={{ flex: 1, backgroundColor: C.garage, direction: locale.direction }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: space['6'], paddingTop: Platform.OS === 'ios' ? space['6'] : insets.top + space['4'], paddingBottom: space['3'], borderBottomWidth: M.border, borderBottomColor: C.border }}>
          <View style={{ flex: 1, gap: space['1'] }}>
            {eyebrow ? <Caps>{eyebrow}</Caps> : null}
            <Heading level={2}>{title}</Heading>
          </View>
          <IconButton testID="sheet-close" icon="x" label="Close" onPress={() => { tick(); onClose(); }} />
        </View>
        <KeyboardAwareScrollViewCompat bottomOffset={space['6']} contentContainerStyle={{ padding: space['6'], gap: space['4'], paddingBottom: insets.bottom + space['8'] }}>
          {children}
        </KeyboardAwareScrollViewCompat>
      </View>
    </Modal>
  );
}

/** Pick from library (or camera) and upload each image as base64 JSON. */
export function PhotoField({ value, onChange, multiple, label = 'Photo', onError }: { value: string[]; onChange: (urls: string[]) => void; multiple?: boolean; label?: string; onError?: (m: string | null) => void }) {
  const { upload } = useWrite();
  const [busy, setBusy] = useState(false);
  const run = async (camera: boolean) => {
    tick();
    onError?.(null);
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) { onError?.('Camera access is off — enable it in Settings to shoot a photo.'); return; }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: 0.55, allowsMultipleSelection: !!multiple && !camera, selectionLimit: multiple ? 6 : 1 };
      const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled) return;
      setBusy(true);
      const urls: string[] = [];
      let failed = false;
      for (const a of res.assets) {
        try {
          if (!a.base64) throw new Error('no data');
          urls.push(await upload(a.base64, a.mimeType ?? 'image/jpeg'));
        } catch { failed = true; }
      }
      if (failed) onError?.('One of those photos could not be uploaded.');
      onChange(multiple ? [...value, ...urls] : urls.slice(0, 1).length ? urls.slice(0, 1) : value);
    } catch {
      onError?.('One of those photos could not be uploaded.');
    } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space['2'] }}>
      <Caps>{label}</Caps>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space['2'] }}>
        {value.map((u) => (
          <View key={u}>
            <MediaImage uri={u} style={{ width: M.emptyMark, height: M.emptyMark, borderRadius: radii.control, backgroundColor: C.border }} contentFit="cover" />
            <Pressable accessibilityLabel="Remove photo" onPress={() => { tick(); onChange(value.filter((x) => x !== u)); }} hitSlop={0} style={{ position: 'absolute', top: 0, right: 0, width: M.touch, height: M.touch, alignItems: 'center', justifyContent: 'center', backgroundColor: C.scrim, borderRadius: radii.control }}>
              <Feather name="x" size={M.icon} color={C.chalk} />
            </Pressable>
          </View>
        ))}
        {(multiple || value.length === 0) && (
          <>
            <Pressable testID="photo-library" onPress={() => run(false)} disabled={busy} style={{ minWidth: M.touch, minHeight: M.touch, padding: space['3'], borderWidth: M.border, borderStyle: 'dashed', borderColor: C.border, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center', gap: space['1'] }}>
              <Feather name="image" size={M.icon} color={C.orange} />
              <Text style={[s.caps]}>{busy ? 'Uploading…' : 'Library'}</Text>
            </Pressable>
            {Platform.OS !== 'web' && (
              <Pressable testID="photo-camera" onPress={() => run(true)} disabled={busy} style={{ minWidth: M.touch, minHeight: M.touch, padding: space['3'], borderWidth: M.border, borderStyle: 'dashed', borderColor: C.border, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center', gap: space['1'] }}>
                <Feather name="camera" size={M.icon} color={C.chalk} />
                <Text style={[s.caps]}>Camera</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
      <Text style={s.hint}>Photos are stored publicly — anyone with the link can open them.</Text>
    </View>
  );
}
