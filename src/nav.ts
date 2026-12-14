import {
  LayoutDashboard, User, Heart, HeartPulse, Briefcase, Landmark, Compass, Palette, BookHeart, Shapes, Settings as Cog, type LucideIcon,
} from 'lucide-react'

export interface NavItem { to: string; label: string; short: string; icon: LucideIcon; end?: boolean }
export const NAV: NavItem[] = [
  { to: '/', label: 'Overview', short: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/my-space', label: 'My Space', short: 'Me', icon: User },
  { to: '/our-space', label: 'Our Space', short: 'Us', icon: Heart },
  { to: '/health', label: 'Health & Fitness', short: 'Health', icon: HeartPulse },
  { to: '/career', label: 'Career & Learning', short: 'Career', icon: Briefcase },
  { to: '/finance', label: 'Finances & Wealth', short: 'Money', icon: Landmark },
  { to: '/aims', label: 'Life Aims', short: 'Aims', icon: Compass },
  { to: '/hobbies', label: 'Hobbies & Interests', short: 'Hobbies', icon: Palette },
  { to: '/memories', label: 'Memories & Experiences', short: 'Memories', icon: BookHeart },
  { to: '/misc', label: 'Miscellaneous', short: 'Misc', icon: Shapes },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: Cog },
]
