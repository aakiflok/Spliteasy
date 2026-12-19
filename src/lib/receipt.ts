import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';
import type { ScannedReceipt } from './receiptFields';

export { toFormFields, type ReceiptFields, type ScannedReceipt } from './receiptFields';

export type Photo = { base64: string; mediaType: string };

/** Opens the camera or photo library. The picture is only held in memory and sent once; it is never saved. */
export async function pickReceiptPhoto(source: 'camera' | 'library'): Promise<Photo | { error: string } | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { error: 'Camera access is off. You can allow it in your browser or phone settings.' };
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, base64: true, allowsEditing: false };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled) return null;
  const asset = res.assets[0];
  if (!asset?.base64) return { error: 'Couldn’t read that photo.' };
  return { base64: asset.base64, mediaType: asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg' };
}

export async function scanReceipt(photo: Photo, currency: string): Promise<{ receipt?: ScannedReceipt; error?: string }> {
  const { data, error } = await supabase.functions.invoke('scan-receipt', { body: { image: photo.base64, mediaType: photo.mediaType, currency } });
  if (error) {
    // Edge function errors carry the friendly message in the response body.
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    return { error: body?.error ?? 'Couldn’t read that receipt. Fill it in by hand.' };
  }
  if (!data?.receipt) return { error: data?.error ?? 'Couldn’t read that receipt.' };
  return { receipt: data.receipt as ScannedReceipt };
}
