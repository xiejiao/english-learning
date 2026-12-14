import type { FamilyMember } from '../types/family'

export function getDemoFamily(): FamilyMember[] {
  return [
    { id: 'demo-student-1', name: '想想', role: 'student', tone: 'blue' },
    { id: 'demo-student-2', name: '小娇', role: 'student', tone: 'violet' },
    { id: 'demo-parent', name: '家长', role: 'parent', tone: 'green' },
  ]
}

export function withDefaultFamily(saved: FamilyMember[]) {
  const merged = new Map(getDemoFamily().map((member) => [member.id, member]))
  for (const member of saved) {
    const original = merged.get(member.id)
    if (!original || original.role === member.role) merged.set(member.id, member)
  }
  return [...merged.values()]
}
