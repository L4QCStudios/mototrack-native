import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";

export function useDesignSystemFonts() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_600SemiBold,
    SpaceGrotesk_500Medium, SpaceGrotesk_700Bold, JetBrainsMono_500Medium,
  });
  return { fontsLoaded, fontError };
}
