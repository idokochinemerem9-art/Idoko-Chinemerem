import { ProfileView } from "@/src/components/ProfileView";
import { useAuth } from "@/src/auth";
import { View } from "react-native";

export default function ProfileTab() {
  const { user } = useAuth();
  if (!user) return <View style={{ flex: 1, backgroundColor: "#09090B" }} />;
  return <ProfileView userId={user.id} />;
}
