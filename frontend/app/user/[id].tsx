import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretLeft } from "phosphor-react-native";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ProfileView } from "@/src/components/ProfileView";
import { makeStyles, useTheme } from "@/src/theme";

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={styles.root}>
      <ProfileView userId={String(id)} />
      <Pressable testID="back-button" onPress={() => router.back()} style={[styles.back, { top: insets.top + 8 }]}>
        <CaretLeft size={22} weight="bold" color={colors.onSurface} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  back: { position: "absolute", left: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(24,24,27,0.7)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
}));
