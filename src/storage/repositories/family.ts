import type { AvatarTone, FamilyMember } from '../../types/family'
import { getDemoFamily } from '../demo-family'
import { db } from '../db'

export function readFamily() {
  return db.transaction('r', db.familyMembers, db.settings, async () => {
    const [members, active] = await Promise.all([db.familyMembers.toArray(), db.settings.get('activeMember')])
    return { members, activeId: active?.value }
  })
}

export function saveMember(member: FamilyMember) {
  return db.familyMembers.add(member)
}

export function updateStudentProfile(id: string, name: string, tone: AvatarTone) {
  return db.transaction('rw', db.familyMembers, async () => {
    const member = await db.familyMembers.get(id) ?? getDemoFamily().find((entry) => entry.id === id)
    if (member?.role !== 'student') throw new Error('找不到这位学生。')
    const updated = { ...member, name, tone }
    await db.familyMembers.put(updated)
    return updated
  })
}

export function saveActiveMember(id: string) {
  return db.settings.put({ key: 'activeMember', value: id })
}

export async function readStudentTextbook(studentId: string) {
  const setting = await db.settings.get(`studentTextbook:${studentId}`)
  return setting?.value
}

export function saveStudentTextbook(studentId: string, textbookId: string) {
  return db.settings.put({ key: `studentTextbook:${studentId}`, value: textbookId })
}
