import { useEffect, useState } from "react";
import { fetchProtectedImage } from "../api";
import { isNativeClient } from "../native-client";
import { resolveServerUrl } from "../server-url";

export function useProtectedImage(path: string): { url: string | undefined; failed: boolean } {
  const native = isNativeClient();
  const [loaded, setLoaded] = useState<{ path: string; url: string }>();
  const [failedPath, setFailedPath] = useState<string>();

  useEffect(() => {
    if (!native) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    fetchProtectedImage(path, controller.signal).then((blob) => {
      objectUrl = URL.createObjectURL(blob);
      setLoaded({ path, url: objectUrl });
    }, () => {
      if (!controller.signal.aborted) setFailedPath(path);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [native, path]);

  if (!native) return { url: resolveServerUrl(path), failed: false };
  return { url: loaded?.path === path ? loaded.url : undefined, failed: failedPath === path };
}
