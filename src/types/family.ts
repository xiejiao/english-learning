export type Role = 'student' | 'parent'
export type AvatarTone = 'blue' | 'violet' | 'green'

export interface FamilyMember {
  id: string
  name: string
  role: Role
  tone: AvatarTone
}
