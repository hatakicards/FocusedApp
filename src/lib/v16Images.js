import { RANKS } from '@/lib/constants';

// Immagini 3D della 1.6 (public/images/v16/). Possono non esserci ancora: chi le usa passa
// sempre anche il fallback (immagine vecchia o icona lucide), vedi components/FallbackImg.jsx.
const BASE = '/images/v16';

export const HERO_IMAGE = `${BASE}/hero-f.webp`;
export const HERO_FALLBACK = '/images/nuovastatua.png';

export const fireImage = (on) => `${BASE}/${on ? 'fire-c.png' : 'fire-c-off.png'}`;

export const statueImage = (categoryId, rankId) => `${BASE}/rank-${categoryId}-${rankId}.png`;

export const rankImage = (rankId) => RANKS.find((r) => r.id === rankId)?.image || RANKS[0].image;
