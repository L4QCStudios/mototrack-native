import React, { forwardRef, useState } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import { Label } from "./typography";
import { C, M, s, space } from "./theme";

export type FieldProps = TextInputProps & { label?: string; hint?: string; error?: string | null };
/** Garage/border 1, radius 12, min 48, teal focus, danger error + explicit message. Caller onFocus/onBlur still fire. */
export const Field = forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function Field({ label, hint, error, style, onFocus, onBlur, ...props }, ref) {
  const [focus, setFocus] = useState(false);
  const editable = props.editable !== false;
  return (
    <View style={{ gap: space["2"] }}>
      {label ? <Label style={{ color: C.chalk }}>{label}</Label> : null}
      <TextInput ref={ref} placeholderTextColor={C.muted} selectionColor={C.teal} accessibilityLabel={props.accessibilityLabel ?? label}
        {...props}
        onFocus={e => { setFocus(true); onFocus?.(e); }}
        onBlur={e => { setFocus(false); onBlur?.(e); }}
        style={[s.input, props.multiline && { minHeight: M.touch * 2, textAlignVertical: "top", paddingTop: space["3"] },
          focus && { borderColor: C.teal, borderWidth: M.focus }, error ? { borderColor: C.danger } : null,
          !editable && { backgroundColor: C.border, color: C.muted }, style]} />
      {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
});
/** Web-name alias. */
export const Input = Field;
