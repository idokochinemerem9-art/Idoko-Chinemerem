import { Image } from "expo-image";
import { Text, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { makeStyles, radius } from "@/src/theme";

export function Avatar({ path, name, size = 44, testID }: { path?: string | null; name?: string; size?: number; testID?: string }) {
  const styles = useStyles();
  const uri = mediaUrl(path);
  const initial = (name ?? "?").trim().charAt(0).toUpperCase();
  return (
    <View testID={testID} style={[styles.wrap, { width: size, height: size, borderRadius: size / 2 }]}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" transition={150} />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: {
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  initial: { color: colors.onBrandTertiary, fontWeight: "700" },
}));
