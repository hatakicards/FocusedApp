import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';

// Foto profilo della Hero card: ridimensionata a 256 px (JPEG) e salvata SOLO su questo
// dispositivo (localStorage), per utente. Non va sul server.
// TODO: per sincronizzarla tra dispositivi serve una migrazione (colonna su user_settings o
// Supabase Storage con policy per utente) e un aggiornamento di Privacy.
const KEY_PREFIX = 'focused_profile_photo_';
const EVENT = 'focused-profile-photo';
export const PHOTO_SIZE = 256;

const keyFor = (userId) => KEY_PREFIX + (userId || 'local');

function read(key) {
  try { return localStorage.getItem(key) || null; } catch { return null; }
}

// Ritaglio quadrato al centro e ridimensionamento a size x size, JPEG.
export async function resizePhoto(file, size = PHOTO_SIZE) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useProfilePhoto() {
  const { user } = useAuth();
  const key = keyFor(user?.id);
  const [photo, setPhotoState] = useState(() => read(key));

  useEffect(() => {
    setPhotoState(read(key));
    const sync = () => setPhotoState(read(key));
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [key]);

  const setPhoto = useCallback((dataUrl) => {
    try {
      if (dataUrl) localStorage.setItem(key, dataUrl);
      else localStorage.removeItem(key);
    } catch (e) {
      console.warn('Profile photo not saved', e);
      return false;
    }
    window.dispatchEvent(new Event(EVENT));
    return true;
  }, [key]);

  return [photo, setPhoto];
}

// Scelta della foto: sul web sempre; nell'app iOS solo dalla 1.6 in su. Le versioni native
// precedenti non hanno NSCameraUsageDescription in Info.plist e iOS chiuderebbe l'app se
// l'utente scegliesse "Scatta foto" dal menu del campo file.
export function useCanPickPhoto() {
  const [can, setCan] = useState(() => !(typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'ios'));
  useEffect(() => {
    if (can) return undefined;
    let alive = true;
    import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((info) => {
        const [major, minor] = String(info?.version || '0').split('.').map((n) => parseInt(n, 10) || 0);
        if (alive) setCan(major > 1 || (major === 1 && minor >= 6));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [can]);
  return can;
}
