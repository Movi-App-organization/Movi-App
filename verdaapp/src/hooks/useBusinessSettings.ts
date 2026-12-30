import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isUnconfirmed } from '../lib/saveFeedback'
import { getBusinessSettings, saveBusinessSettings } from '../services/business-settings-service'

const KEY = ['business-settings']

/** El endpoint es solo del admin: con otro rol hay que pasar `enabled = false`. */
export function useBusinessSettings(enabled = true) {
  const { data, error, isFetchedAfterMount, refetch } = useQuery({ queryKey: KEY, queryFn: getBusinessSettings, enabled })
  return { data: data ?? null, error, isFetchedAfterMount, refetch }
}

export function useSaveBusinessSettings() {
  const qc = useQueryClient()
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: KEY })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
  return useMutation({
    mutationFn: saveBusinessSettings,
    onSuccess: invalidate,
    onError: (err) => isUnconfirmed(err) && invalidate(),
  })
}
