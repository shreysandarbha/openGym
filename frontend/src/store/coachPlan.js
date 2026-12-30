import { useEffect } from 'react'
import { create } from 'zustand'
import { api } from '../lib/api.js'
import { useStore } from './useStore.js'

// Derived data stays outside the member's synced personal profile.
export const useCoachPlan = create(() => ({owner:null,team:null}))
let revision = 0
export function receivePlan(owner,team) {
  if (owner !== useStore.getState().user?.id) return
  revision++
  useCoachPlan.setState({owner,team})
}
export function usePlanRefresh(user,path) {
  useEffect(() => {
    if (!user || user.role==='coach') {
      useCoachPlan.setState({owner:null,team:null})
      return
    }
    let active = true
    async function refresh() {
      const stamp = ++revision
      try {
        const team = await api('/api/coaching')
        if (active && stamp===revision) receivePlan(user.id,team)
      } catch {
        if (active && stamp===revision) {
          const last = useCoachPlan.getState()
          receivePlan(user.id,{...(last.owner===user.id ? last.team : {}),offline:true})
        }
      }
    }
    refresh()
    window.addEventListener('focus',refresh)
    const timer = setInterval(refresh,60000)
    return () => { active=false; clearInterval(timer); window.removeEventListener('focus',refresh) }
  },[user?.id,user?.role,path])
}
export function useTeam() {
  const id = useStore(s=>s.user?.id)
  return useCoachPlan(s=>s.owner===id ? s.team : null)
}
export function useScheduledState() {
  const S = useStore(s=>s.S)
  const team = useTeam()
  return team ? {...S,coachAssignments:team.assignments} : S
}
