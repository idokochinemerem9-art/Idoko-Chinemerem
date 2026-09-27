import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";

// Cross-platform share that actually works on web too (falls back to clipboard).
export async function shareContent(message: string, url?: string): Promise<"shared" | "copied" | "cancelled"> {
  const full = url ? `${message}\n${url}` : message;
  if (Platform.OS === "web") {
    const nav: any = typeof navigator !== "undefined" ? navigator : undefined;
    if (nav?.share) {
      try {
        await nav.share({ text: message, url });
        return "shared";
      } catch {
        return "cancelled";
      }
    }
    await Clipboard.setStringAsync(full);
    return "copied";
  }
  const res = await Share.share({ message: full });
  return res.action === Share.sharedAction ? "shared" : "cancelled";
}
