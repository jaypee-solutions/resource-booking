import { Bell, KeyRound, ListChecks, ShieldCheck, Users, UsersRound } from 'lucide-react'
import { Audit } from './Audit'
import { BookingGroups } from './BookingGroups'
import { de } from './de'
import { Notifications } from './Notifications'
import { Permissions } from './Permissions'
import { Privacy } from './Privacy'
import { UserManagement } from './UserManagement'

export const management = [
  { path: '/manage/users', label: de.nav.users, icon: Users, Page: UserManagement },
  { path: '/manage/permissions', label: de.nav.permissions, icon: KeyRound, Page: Permissions },
  { path: '/manage/groups', label: de.nav.groups, icon: UsersRound, Page: BookingGroups },
  { path: '/manage/notifications', label: de.nav.notifications, icon: Bell, Page: Notifications },
  { path: '/manage/audit', label: de.nav.audit, icon: ListChecks, Page: Audit },
  { path: '/manage/privacy', label: de.privacy, icon: ShieldCheck, Page: Privacy },
] as const
