import { useMemo } from 'react';
import { useActivities, useRatings, useGoals, useLifeStats, useUserSettings } from '@/lib/useAppData';
import { CATEGORIES } from '@/lib/constants';
import { computeCategoryRank } from '@/lib/productivity';
import { getLifeStatsForProfile } from '@/lib/statsConfig';

// Overall (1-100) della Hero card, formula decisa dall'utente:
// - ogni rank vale bronzo 30, argento 45, oro 65, pro 82, elite 100 (senza rank: bronzo);
// - overall dei rank = media dei 3 valori;
// - overall delle statistiche = media dei valori dell'ultima rilevazione Life Stats (1-100);
// - overall = media dei due, arrotondata; senza statistiche e' l'overall dei rank.
export const RANK_VALUES = { bronzo: 30, argento: 45, oro: 65, pro: 82, elite: 100 };

const avg = (list) => list.reduce((s, v) => s + v, 0) / list.length;

export function computeOverall(rankIds, statValues) {
  const rankVals = (rankIds || []).map((id) => RANK_VALUES[id] ?? RANK_VALUES.bronzo);
  const ranksOverall = rankVals.length ? avg(rankVals) : RANK_VALUES.bronzo;
  const stats = (statValues || []).map(Number).filter((v) => Number.isFinite(v));
  const statsOverall = stats.length ? avg(stats) : null;
  const overall = statsOverall == null ? ranksOverall : (ranksOverall + statsOverall) / 2;
  return {
    overall: Math.round(overall),
    ranksOverall: Math.round(ranksOverall),
    statsOverall: statsOverall == null ? null : Math.round(statsOverall),
  };
}

// Ultima rilevazione Life Stats, stesso criterio di LifeStatsTab.
export function latestLifeStat(list) {
  return [...(list || [])].sort((a, b) => (b.created_date || '').localeCompare(a.created_date || ''))[0] || null;
}

export function useOverall() {
  const { data: activities } = useActivities();
  const { data: ratings } = useRatings();
  const { data: goals } = useGoals();
  const { data: lifeStats } = useLifeStats();
  const { data: settings } = useUserSettings();
  const profileType = settings?.profile_type || 'base';

  return useMemo(() => {
    const ranks = CATEGORIES.map((cat) => ({
      categoryId: cat.id,
      rankInfo: computeCategoryRank(cat.id, activities || [], ratings || [], goals || []),
    }));
    const current = latestLifeStat(lifeStats);
    const stats = current
      ? getLifeStatsForProfile(profileType)
        .map((s) => ({ ...s, value: current[s.id] }))
        .filter((s) => s.value != null && Number.isFinite(Number(s.value)))
      : [];
    const result = computeOverall(ranks.map((r) => r.rankInfo.rank?.id), stats.map((s) => s.value));
    return { ...result, ranks, stats };
  }, [activities, ratings, goals, lifeStats, profileType]);
}
