import { Image } from '@/components/ui/image';
import { RANKS, SHINE_RANKS } from '@/lib/constants';
import RankShine from '@/components/RankShine';
import RankStatue from '@/components/RankStatue';
import { cn } from '@/lib/utils';

// Con categoryId mostra la statuetta dell'area (1.6), con fallback al medaglione.
export default function RankBadge({ rankId, categoryId, size = 'md', showName = true }) {
  const rank = RANKS.find((r) => r.id === rankId);
  const dims = size === 'xl' ? 140 : size === 'lg' ? 80 : size === 'md' ? 56 : 40;

  if (!rank) {
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-full bg-muted flex items-center justify-center text-muted-foreground text-xs" style={{ width: dims, height: dims }}>
          —
        </div>
        {showName && <span className="text-xs text-muted-foreground">Nessun rank</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {categoryId ? (
        <RankStatue categoryId={categoryId} rankId={rank.id} size={dims} />
      ) : (
        <div className="relative rounded-full overflow-hidden" style={{ width: dims, height: dims }}>
          <Image
            src={rank.image}
            alt={rank.name}
            fittingType="fit"
            className="w-full h-full object-contain"
          />
          {SHINE_RANKS.has(rank.id) && <RankShine image={rank.image} />}
        </div>
      )}
      {showName && (
        <span className={cn('font-medium tracking-tight', size === 'xl' ? 'text-lg' : size === 'lg' ? 'text-base' : 'text-xs')}>
          {rank.name}
        </span>
      )}
    </div>
  );
}