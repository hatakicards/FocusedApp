import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Camera, User } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/AuthContext';
import { useOverall } from '@/lib/overall';
import { useProfilePhoto, resizePhoto, useCanPickPhoto } from '@/lib/profilePhoto';
import RankStatue from '@/components/RankStatue';

// Hero card (1.6): la carta da giocatore dell'utente. Si apre toccando "Overall" in Today.
// Visibile a tutti; il tocco su una statuetta porta a LifeGame, che resta Pro come prima.
export default function HeroCard() {
  const t = useT();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { overall, ranksOverall, statsOverall, ranks, stats } = useOverall();
  const [photo, setPhoto] = useProfilePhoto();
  const [photoError, setPhotoError] = useState(false);
  const fileRef = useRef(null);
  const canPick = useCanPickPhoto();

  const name = user?.isGuest ? t('hero_guest') : (user?.full_name || '').trim();
  const initials = user?.isGuest ? '' : name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(false);
    try {
      const dataUrl = await resizePhoto(file);
      if (!setPhoto(dataUrl)) setPhotoError(true);
    } catch (err) {
      console.warn('Profile photo failed', err);
      setPhotoError(true);
    }
  };

  return (
    <div className="px-5 safe-top pb-10 min-h-screen">
      <header className="mb-5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label={t('nc_back')}
          className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-foreground active:scale-95"
        >
          <ChevronLeft size={22} />
        </button>
        <h1 className="text-lg font-semibold tracking-tight">{t('hero_title')}</h1>
      </header>

      <div className="titanium-tile relative mx-auto max-w-sm overflow-hidden rounded-[28px] border border-white/15 p-5">
        <div aria-hidden className="titanium-glow pointer-events-none absolute inset-0" />

        <div className="relative flex items-start justify-between gap-4">
          <div className="pt-1">
            <p className="titanium-text text-6xl font-bold leading-none tabular-nums">{overall}</p>
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">{t('hero_overall')}</p>
          </div>

          <button
            type="button"
            onClick={() => canPick && fileRef.current?.click()}
            disabled={!canPick}
            aria-label={t('hero_photo_change')}
            className="relative h-28 w-28 shrink-0 rounded-3xl border border-white/20 bg-foreground/5 active:scale-[0.97]"
          >
            <span className="absolute inset-0 overflow-hidden rounded-3xl">
              {photo ? (
                <img src={photo} alt="" draggable={false} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-3xl font-semibold text-muted-foreground">
                  {initials || <User size={40} strokeWidth={1.5} />}
                </span>
              )}
            </span>
            {canPick && <span className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-background text-foreground">
              <Camera size={15} />
            </span>}
          </button>
          {canPick && <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={onFile} />}
        </div>

        {photoError && <p className="relative mt-2 text-right text-[11px] text-red-400">{t('hero_photo_error')}</p>}

        <p className="relative mt-4 truncate text-2xl font-bold tracking-tight">{name || t('hero_title')}</p>

        <div className="relative my-4 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

        <div className="relative grid grid-cols-3 gap-2">
          {ranks.map(({ categoryId, rankInfo }) => (
            <button
              key={categoryId}
              type="button"
              onClick={() => navigate('/obiettivi')}
              className="flex flex-col items-center gap-1 rounded-2xl p-1.5 text-center active:scale-95"
            >
              <RankStatue categoryId={categoryId} rankId={rankInfo.rank?.id} size={64} />
              <span className="w-full truncate text-[10px] text-muted-foreground">{t('cat_' + categoryId + '_short')}</span>
              <span className="text-xs font-semibold">{t('rank_' + (rankInfo.rank?.id || 'bronzo'))}</span>
            </button>
          ))}
        </div>

        <div className="relative my-4 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

        {stats.length > 0 ? (
          <div className="relative grid grid-cols-2 gap-x-4 gap-y-2.5">
            {stats.map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.id} className="flex items-center gap-2 min-w-0">
                  <Icon size={14} className="shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate text-xs text-muted-foreground">{t('stat_' + s.id)}</span>
                  <span className="text-sm font-bold tabular-nums">{Math.round(Number(s.value))}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/obiettivi?tab=lifestats')}
            className="relative w-full text-center text-xs text-muted-foreground"
          >
            {t('hero_no_stats')}
          </button>
        )}

        <p className="relative mt-5 text-center text-[10px] leading-relaxed text-muted-foreground/80">
          {statsOverall == null
            ? t('hero_formula_no_stats').replace('{r}', String(ranksOverall))
            : t('hero_formula').replace('{r}', String(ranksOverall)).replace('{s}', String(statsOverall))}
        </p>
      </div>
    </div>
  );
}
