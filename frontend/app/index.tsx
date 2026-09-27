import { Redirect } from "expo-router";
import { useEffect, useState } from "react";

import { useAuth } from "@/src/auth";
import { HelloSplash } from "@/src/components/HelloSplash";

export default function Index() {
  const { user, loading } = useAuth();
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), 1600);
    return () => clearTimeout(t);
  }, []);

  if (loading || !minElapsed) {
    return <HelloSplash />;
  }

  return <Redirect href={user ? "/(tabs)" : "/(auth)/login"} />;
}
