import Constants from 'expo-constants';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { readBytes } from '@/lib/read-bytes';
import { supabase } from '@/lib/supabase';

export const ORG_ASSETS_BUCKET = 'org-assets';
const LOGO_EDGE = 512;

export function logoUrl(path: string | null | undefined) {
  return path ? supabase.storage.from(ORG_ASSETS_BUCKET).getPublicUrl(path).data.publicUrl : null;
}

/** Full public link on the web build (respects experiments.baseUrl); the path alone elsewhere. */
export function joinLink(slug: string) {
  const path = `/join/${slug}`;
  if (Platform.OS !== 'web' || typeof window === 'undefined') return path;
  // The preview build lives at <base>/preview; links people share always point at the real app.
  const base = ((Constants.expoConfig?.experiments?.baseUrl as string | undefined) ?? '').replace(/\/preview$/, '');
  return `${window.location.origin}${base}${path}`;
}

export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (e) {
    console.warn('[org] no device time zone', e);
    return 'UTC';
  }
}

/**
 * Lets the owner pick a logo, shrinks it to at most 512 px (PNG keeps transparency) and uploads it to
 * `<orgId>/logo-<time>.png` (storage policy: only that org's owner). Returns the object name, or null if cancelled.
 */
export async function uploadLogo(orgId: string) {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];

  let uri: string;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > LOGO_EDGE) {
      ctx.resize(asset.width >= asset.height ? { width: LOGO_EDGE } : { height: LOGO_EDGE });
    }
    const image = await ctx.renderAsync();
    uri = (await image.saveAsync({ format: SaveFormat.PNG })).uri;
  } catch (e) {
    console.error('[org] logo processing failed', e);
    throw new Error("Couldn't prepare that image. Try a PNG or JPEG.");
  }
  const path = `${orgId}/logo-${Date.now()}.png`;
  const bytes = await readBytes(uri);
  const { error } = await supabase.storage.from(ORG_ASSETS_BUCKET).upload(path, bytes, { contentType: 'image/png' });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}
