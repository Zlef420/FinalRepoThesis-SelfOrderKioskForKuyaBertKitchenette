import { useCallback, useEffect, useRef, useState } from "react";

export async function api(path, options = {}) {
  const { body, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api" + path, {
      ...rest,
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal || controller.signal,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(
        data?.error ||
          "Request failed (" + response.status + "). Please try again.",
      );
      error.status = response.status;
      if (response.status === 401)
        window.dispatchEvent(new Event("session-expired"));
      throw error;
    }
    if (data === null)
      throw new Error("The local server returned an invalid response.");
    return data;
  } catch (error) {
    if (error instanceof TypeError || error.name === "AbortError") {
      throw new Error(
        "Cannot reach the local server. Check that the host computer is on and this device is connected to the same network.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const money = (centavos) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    (centavos || 0) / 100,
  );

export function requestId() {
  // getRandomValues works over HTTP on a private LAN, unlike randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export async function uploadImage(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPG, PNG, or WebP image.");
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Choose an image smaller than 5 MB.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
  return (await api("/uploads", { method: "POST", body: { data } })).url;
}

export function usePolling(path, interval = 4000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    if (!path) {
      setLoading(false);
      return null;
    }
    try {
      const value = await api(path);
      if (current === generation.current) {
        setData(value);
        setError(null);
      }
      return value;
    } catch (err) {
      if (current === generation.current) setError(err);
      return null;
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    let active = true;
    let timer;
    setData(null);
    setLoading(true);
    const poll = async () => {
      await refresh();
      if (active && interval > 0) timer = setTimeout(poll, interval);
    };
    poll();
    return () => {
      active = false;
      invalidate();
      clearTimeout(timer);
    };
  }, [refresh, interval, invalidate]);
  return { data, error, loading, refresh };
}
