// Design tokens for Hello App — "Glass / Luxe" DARK personality.
// Deep obsidian surfaces + vibrant ruby accents + frosted glass depth.
//
// The keys match the "color" block of /app/design_guidelines.json. The app is
// dark-only, so the dark palette lives in the single active scheme.
//
// Usage:
//   const useStyles = makeStyles((colors) => ({ card: { backgroundColor: colors.surfaceSecondary } }));
//   const { colors } = useTheme(); // for icon color / placeholder props

import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const dark = {
  surface: "#09090B",
  onSurface: "#FFFFFF",
  surfaceSecondary: "#18181B",
  onSurfaceSecondary: "#FAFAFA",
  surfaceTertiary: "#27272A",
  onSurfaceTertiary: "#F4F4F5",
  surfaceInverse: "#FFFFFF",
  onSurfaceInverse: "#09090B",
  muted: "#A1A1AA",

  brand: "#E11D48",
  onBrand: "#FFFFFF",
  brandPrimary: "#BE123C",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#F43F5E",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#4C0519",
  onBrandTertiary: "#FFE4E6",

  success: "#059669",
  onSuccess: "#FFFFFF",
  warning: "#D97706",
  onWarning: "#FFFFFF",
  error: "#DC2626",
  onError: "#FFFFFF",
  info: "#0D9488",
  onInfo: "#FFFFFF",

  border: "#3F3F46",
  borderStrong: "#52525B",
  divider: "#27272A",
};

export type ThemeColors = typeof dark;

export const defaultScheme = "dark" satisfies ColorScheme;

// App ships dark-only. The dark palette is registered under both keys so the
// app renders identically regardless of the device setting.
export const themes: { light: ThemeColors; dark?: ThemeColors } = { light: dark, dark };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

// Force dark chrome on native surfaces.
setColorScheme?.("dark");

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme = system && themes[system] ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.light };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}

// Shared spacing / radius tokens from design_guidelines.json.
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, "2xl": 32, "3xl": 48 } as const;
export const radius = { sm: 6, md: 12, lg: 20, pill: 999 } as const;
export const fontSize = { sm: 12, base: 14, lg: 16, xl: 20, "2xl": 24 } as const;
