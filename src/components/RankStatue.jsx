import { useState } from 'react';
import { RANKS, SHINE_RANKS } from '@/lib/constants';
import { statueImage } from '@/lib/v16Images';
import RankShine from '@/components/RankShine';

// Rank di un'area come statuetta 3D (1.6): public/images/v16/rank-<area>-<livello>.png.
// Se la statuetta non c'e' ancora mostra il medaglione di prima (con il riflesso per Pro/Elite).
export default function RankStatue({ categoryId, rankId, size = 56, className = '' }) {
  const rank = RANKS.find((r) => r.id === rankId) || RANKS[0];
  const statue = categoryId ? statueImage(categoryId, rank.id) : null;
  const [failed, setFailed] = useState(null);
  const useStatue = statue && failed !== statue;

  return (
    <div
      className={`relative shrink-0 ${useStatue ? '' : 'rounded-full overflow-hidden'} ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        key={useStatue ? statue : rank.image}
        src={useStatue ? statue : rank.image}
        alt={useStatue ? '' : rank.name}
        draggable={false}
        onError={() => useStatue && setFailed(statue)}
        className="h-full w-full object-contain"
      />
      {!useStatue && SHINE_RANKS.has(rank.id) && <RankShine image={rank.image} />}
    </div>
  );
}
