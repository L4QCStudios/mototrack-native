import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Caps, Display, s, tick } from '@/components/ui';
import { mediaUrl } from '@/lib/geo';
import colors from '@/constants/colors';
import { useColors } from '@/hooks/useColors';
import { useWrite } from '@/lib/data';

const C = colors.dark;

export function Sheet({ open, onClose, title, eyebrow, children }: { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const t = useColors();
  return (
    <Modal visible={open} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={onClose} transparent={false}>
      <View style={{ flex: 1, backgroundColor: C.popover }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 20 : insets.top + 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <View style={{ flex: 1, gap: 4 }}>
            {eyebrow ? <Caps color={t.primary}>{eyebrow}</Caps> : null}
            <Display size={26}>{title.toUpperCase()}</Display>
          </View>
          <Pressable testID="sheet-close" accessibilityLabel="Close" hitSlop={10} onPress={() => { tick(); onClose(); }} style={s.iconBtn}>
            <Feather name="x" size={18} color={C.foreground} />
          </Pressable>
        </View>
        <KeyboardAwareScrollViewCompat bottomOffset={24} contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: insets.bottom + 40 }}>
          {children}
        </KeyboardAwareScrollViewCompat>
      </View>
    </Modal>
  );
}

/** Pick from library (or camera) and upload each image as base64 JSON. */
export function PhotoField({ value, onChange, multiple, label = 'Photo', onError }: { value: string[]; onChange: (urls: string[]) => void; multiple?: boolean; label?: string; onError?: (m: string | null) => void }) {
  const { upload } = useWrite();
  const t = useColors();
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
    <View style={{ gap: 8 }}>
      <Caps>{label}</Caps>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {value.map((u) => (
          <View key={u}>
            <Image source={{ uri: mediaUrl(u) }} style={{ width: 84, height: 84, borderRadius: 3, backgroundColor: C.secondary }} contentFit="cover" />
            <Pressable accessibilityLabel="Remove photo" onPress={() => { tick(); onChange(value.filter((x) => x !== u)); }} style={{ position: 'absolute', top: 4, right: 4, backgroundColor: C.scrim, padding: 4, borderRadius: 3 }}>
              <Feather name="x" size={12} color={C.foreground} />
            </Pressable>
          </View>
        ))}
        {(multiple || value.length === 0) && (
          <>
            <Pressable testID="photo-library" onPress={() => run(false)} disabled={busy} style={{ width: 84, height: 84, borderWidth: 1, borderStyle: 'dashed', borderColor: t.primary + '66', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Feather name="image" size={18} color={t.primary} />
              <Text style={[s.caps, { fontSize: 9 }]}>{busy ? 'Uploading…' : 'Library'}</Text>
            </Pressable>
            {Platform.OS !== 'web' && (
              <Pressable testID="photo-camera" onPress={() => run(true)} disabled={busy} style={{ width: 84, height: 84, borderWidth: 1, borderStyle: 'dashed', borderColor: C.border, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                <Feather name="camera" size={18} color={C.foreground} />
                <Text style={[s.caps, { fontSize: 9 }]}>Camera</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
      <Text style={s.hint}>Photos are stored publicly — anyone with the link can open them.</Text>
    </View>
  );
}
