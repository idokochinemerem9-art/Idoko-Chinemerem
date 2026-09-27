import { Platform } from "react-native";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}
export function getAuthToken() {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${BASE}/api${path}`, { ...options, headers });
  const text = await res.text();
  let body: any = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { detail: text };
  }
  if (!res.ok) {
    const msg = typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return body as T;
}

// Build an authenticated media URL usable directly by <Image /> (token in query).
export function mediaUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  const t = authToken ? `?token=${encodeURIComponent(authToken)}` : "";
  return `${BASE}/api/files/${path}${t}`;
}

// Upload a recorded audio clip for speech-to-text; returns the transcript.
export async function transcribeAudio(uri: string): Promise<string> {
  const form = new FormData();
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    form.append("file", blob, "audio.webm");
  } else {
    form.append("file", { uri, name: "audio.m4a", type: "audio/m4a" } as any);
  }
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${BASE}/api/assistant/stt`, { method: "POST", headers, body: form as any });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.detail ?? "Transcription failed", res.status);
  return body.text as string;
}

// Upload a local file (image/video) picked from the device. Returns storage path.
export async function uploadFile(uri: string, name = "upload.jpg", type = "image/jpeg"): Promise<string> {
  const form = new FormData();
  if (Platform.OS === "web") {
    const blob = await (await fetch(uri)).blob();
    form.append("file", blob, name);
  } else {
    form.append("file", { uri, name, type } as any);
  }
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${BASE}/api/upload`, { method: "POST", headers, body: form as any });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.detail ?? "Upload failed", res.status);
  return body.path as string;
}
