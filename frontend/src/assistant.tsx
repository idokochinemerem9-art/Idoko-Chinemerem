import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { storage } from "@/src/utils/storage";

export type VoiceGender = "male" | "female";

type AssistantState = {
  open: boolean;
  voiceEnabled: boolean;
  voiceGender: VoiceGender;
  show: () => void;
  hide: () => void;
  setVoiceEnabled: (v: boolean) => void;
  setVoiceGender: (v: VoiceGender) => void;
};

const AssistantContext = createContext<AssistantState | null>(null);
const KEY_ENABLED = "hello_assistant_enabled";
const KEY_GENDER = "hello_assistant_gender";

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [voiceEnabled, setVE] = useState(true);
  const [voiceGender, setVG] = useState<VoiceGender>("female");

  useEffect(() => {
    (async () => {
      const en = await storage.getItem<boolean>(KEY_ENABLED, true);
      const g = await storage.getItem<string>(KEY_GENDER, "female");
      setVE(en !== false);
      setVG(g === "male" ? "male" : "female");
    })();
  }, []);

  const setVoiceEnabled = useCallback((v: boolean) => {
    setVE(v);
    storage.setItem(KEY_ENABLED, v);
  }, []);

  const setVoiceGender = useCallback((v: VoiceGender) => {
    setVG(v);
    storage.setItem(KEY_GENDER, v);
  }, []);

  const value = useMemo(
    () => ({ open, voiceEnabled, voiceGender, show: () => setOpen(true), hide: () => setOpen(false), setVoiceEnabled, setVoiceGender }),
    [open, voiceEnabled, voiceGender, setVoiceEnabled, setVoiceGender],
  );

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant must be used within AssistantProvider");
  return ctx;
}
