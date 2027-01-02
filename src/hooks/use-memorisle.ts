import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  claimDailyQuest,
  createIsland,
  createQuizAttempt,
  generateIslandZones,
  generateZoneQuiz,
  getDashboard,
  getDueReviews,
  getIsland,
  getProfile,
  getQuizAccess,
  getZone,
  purchaseStreakFreeze,
  refillEnergy,
  refillEnergyWithGems,
  updateIsland,
  updateProfile,
} from "@/lib/api";
import type { QuizAttemptInput, UserProfile } from "@/lib/types";

export const getGetDashboardQueryKey = () => ["dashboard"] as const;
export const getGetDueReviewsQueryKey = () => ["reviews"] as const;
export const getGetIslandQueryKey = (islandId: string) => ["island", islandId] as const;
export const getGetProfileQueryKey = () => ["profile"] as const;
export const getGetQuizAccessQueryKey = (zoneId: string) => ["quiz-access", zoneId] as const;
export const getGetZoneQueryKey = (zoneId: string) => ["zone", zoneId] as const;

export function useGetDashboard() {
  return useQuery({ queryKey: getGetDashboardQueryKey(), queryFn: getDashboard });
}

export function useGetDueReviews() {
  return useQuery({ queryKey: getGetDueReviewsQueryKey(), queryFn: getDueReviews });
}

export function useGetIsland(islandId: string) {
  return useQuery({
    queryKey: getGetIslandQueryKey(islandId),
    queryFn: () => getIsland(islandId),
    enabled: Boolean(islandId),
  });
}

export function useCreateIsland() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ data }: { data: Parameters<typeof createIsland>[0] }) => createIsland(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["islands"] });
    },
  });
}

export function useUpdateIsland() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ islandId, data }: { islandId: string; data: Parameters<typeof updateIsland>[1] }) => updateIsland(islandId, data),
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: getGetIslandQueryKey(variables.islandId) });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useGenerateIslandZones() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ islandId }: { islandId: string }) => generateIslandZones(islandId),
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: getGetIslandQueryKey(variables.islandId) });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useGetZone(zoneId: string) {
  return useQuery({
    queryKey: getGetZoneQueryKey(zoneId),
    queryFn: () => getZone(zoneId),
    enabled: Boolean(zoneId),
  });
}

/**
 * Pre-quiz energy preview. Polls while the out-of-energy screen is showing so
 * a passive refill that lands while the learner is reading clears the screen.
 */
export function useGetQuizAccess(zoneId: string) {
  return useQuery({
    queryKey: getGetQuizAccessQueryKey(zoneId),
    queryFn: () => getQuizAccess(zoneId),
    enabled: Boolean(zoneId),
    refetchInterval: (query) => (query.state.data?.showOutOfEnergy ? 15_000 : false),
  });
}

export function useGenerateZoneQuiz() {
  return useMutation({
    mutationFn: ({ zoneId }: { zoneId: string }) => generateZoneQuiz(zoneId),
  });
}

export function useCreateQuizAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ data }: { data: QuizAttemptInput }) => createQuizAttempt(data),
    onSuccess: (result) => {
      // The attempt response already carries the updated profile, so put it in
      // the cache rather than asking for it again while the learner reads their
      // score. Merge over the cached profile to keep the refill-today and
      // cost fields the RPC does not return. The rest are marked stale and
      // refetched when next opened.
      queryClient.setQueryData<UserProfile>(getGetProfileQueryKey(), (current) =>
        current ? { ...current, ...result.profile } : result.profile,
      );
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["island"] });
      void queryClient.invalidateQueries({ queryKey: ["zone"] });
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      void queryClient.invalidateQueries({ queryKey: ["quiz-access"] });
    },
  });
}

export function useGetProfile() {
  return useQuery({ queryKey: getGetProfileQueryKey(), queryFn: getProfile });
}

/**
 * Pulls any energy that has accrued while the app stayed open. The server
 * also heals on read, so this is only needed when the countdown expires in a
 * tab that is already showing the old value.
 */
export function useRefillEnergy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: refillEnergy,
    onSuccess: (data) => {
      queryClient.setQueryData<UserProfile>(getGetProfileQueryKey(), (current) =>
        current
          ? { ...current, energy: data.energy, energyLastRefill: data.energyLastRefill }
          : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["quiz-access"] });
    },
  });
}

export function useRefillEnergyWithGems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: refillEnergyWithGems,
    onSuccess: (data) => {
      queryClient.setQueryData<UserProfile>(getGetProfileQueryKey(), (current) =>
        current
          ? {
              ...current,
              energy: data.energy,
              energyLastRefill: data.energyLastRefill,
              gems: data.gems,
              energyRefillUsedToday: true,
            }
          : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["quiz-access"] });
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ data }: { data: Parameters<typeof updateProfile>[0] }) => updateProfile(data),
    onSuccess: (profile) => {
      queryClient.setQueryData(getGetProfileQueryKey(), profile);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function usePurchaseStreakFreeze() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: purchaseStreakFreeze,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useClaimDailyQuest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ questId }: { questId: string }) => claimDailyQuest(questId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}