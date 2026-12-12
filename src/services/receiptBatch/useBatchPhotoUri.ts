import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { resolveFile } from './images';
import { webPhotoStore } from './webPhotoStore';

/**
 * Resolves a batch photo to a display URI. Native uses the document directory;
 * web creates a short-lived object URL from the IndexedDB blob.
 */
export function useBatchPhotoUri(userId: string, fileName: string): string | null {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!fileName) {
      setUri(null);
      return () => {
        active = false;
      };
    }

    if (Platform.OS !== 'web') {
      try {
        setUri(resolveFile(userId, fileName).uri);
      } catch {
        setUri(null);
      }
      return () => {
        active = false;
      };
    }

    void webPhotoStore
      .previewUri(userId, fileName)
      .then((next) => {
        if (!active) {
          if (next) URL.revokeObjectURL(next);
          return;
        }
        objectUrl = next;
        setUri(next);
      })
      .catch(() => {
        if (active) setUri(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, fileName]);

  return uri;
}
