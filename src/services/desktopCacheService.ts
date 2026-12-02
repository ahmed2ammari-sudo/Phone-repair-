import { invoke, isTauri } from '@tauri-apps/api/core';

export interface DesktopCachedDocument {
  documentId: string;
  payload: Record<string, unknown>;
  serverUpdatedAtMs: number | null;
  localUpdatedAtMs: number;
  syncState: 'clean' | 'pending' | 'conflict';
}

const ALLOWED_COLLECTIONS = new Set([
  'products',
  'productVariants',
  'categories',
  'brands',
  'qualityGrades',
  'technologies',
  'deviceModels',
  'suppliers',
  'users',
]);

export function isDesktopRuntime(): boolean {
  return isTauri();
}

/**
 * Persist a server-confirmed Firestore snapshot into the desktop cache.
 * Browser builds deliberately do nothing.
 */
export async function persistDesktopCollection<T extends { id: string }>(
  userId: string,
  collectionName: string,
  documents: T[],
): Promise<void> {
  if (!isTauri()) return;
  if (!ALLOWED_COLLECTIONS.has(collectionName)) {
    throw new Error(`Unsupported local cache collection: ${collectionName}`);
  }
  if (!userId) throw new Error('Cannot persist a cache without an authenticated user ID');

  await invoke('cache_replace_collection', {
    userId,
    collectionName,
    documents: documents.map(document => {
      const payload = Object.fromEntries(
        Object.entries(document).filter(([key]) => key !== 'id'),
      );
      return { documentId: document.id, payload };
    }),
    serverUpdatedAtMs: Date.now(),
  });
}

export async function readDesktopCollection(
  userId: string,
  collectionName: string,
): Promise<DesktopCachedDocument[]> {
  if (!isTauri()) return [];
  if (!ALLOWED_COLLECTIONS.has(collectionName)) {
    throw new Error(`Unsupported local cache collection: ${collectionName}`);
  }
  if (!userId) throw new Error('Cannot read a cache without an authenticated user ID');

  return invoke<DesktopCachedDocument[]>('cache_read_collection', {
    userId,
    collectionName,
  });
}
