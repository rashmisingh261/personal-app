import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Briefcase, Heart, HeartPulse, Landmark, Compass, Palette, BookHeart, Shapes, User } from 'lucide-react'
import { moduleByKey } from '../data/modules'
import type { RecordRow } from '../data/types'
import { Tabs, type TabDef } from '../components/ui'
import { ModulePage } from './ModulePage'
import { WealthDashboard } from './WealthDashboard'
import { useFinanceData } from '../lib/useFinanceData'
import { LoansTab } from './finance/LoansTab'
import { CardsTab } from './finance/CardsTab'
import { SavingsTab } from './finance/SavingsTab'
import { MonthlyTab } from './finance/MonthlyTab'

function Section({ title, blurb, icon, tabs }: { title: string; blurb: string; icon: ReactNode; tabs: TabDef[] }) {
  const [params, setParams] = useSearchParams()
  const select = (id: string) => setParams({ tab: id }, { replace: true })
  return (
    <div className="space-y-3">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">{icon}{title}</h1>
        <p className="text-sm text-stone-500">{blurb}</p>
      </header>
      <Tabs tabs={tabs} selected={params.get('tab') ?? tabs[0].id} onSelect={select} />
    </div>
  )
}
const ico = (I: typeof Heart) => <I className="h-6 w-6 text-rose-600" />
const mod = (key: string, extra: Partial<Parameters<typeof ModulePage>[0]> = {}) =>
  <ModulePage module={moduleByKey(key)} embedded {...extra} />

const openTrip = (r: RecordRow) => r.status !== 'done'
const pastTrip = (r: RecordRow) => r.status === 'done'
const careerGoal = (r: RecordRow) => r.category === 'Career' || r.category === 'Learning'

export const MySpace = () => (
  <Section title="My Space" icon={ico(User)} blurb="Everything you own. Private items are visible only to you; anything you've shared shows a globe."
    tabs={[
      { id: 'goals', label: 'Goals', node: mod('goals', { lockedScope: 'mine', heading: 'My goals' }) },
      { id: 'habits', label: 'Habits', node: mod('habits', { lockedScope: 'mine', heading: 'My habits' }) },
      { id: 'tasks', label: 'Tasks', node: mod('tasks', { lockedScope: 'mine', heading: 'My tasks' }) },
      { id: 'notes', label: 'Notes', node: mod('notes', { lockedScope: 'mine', heading: 'My notes' }) },
    ]} />
)

export const OurSpace = () => (
  <Section title="Our Space" icon={ico(Heart)} blurb="The shared couple workspace. Only items marked “Shared with partner” appear here, and new items default to shared."
    tabs={[
      { id: 'goals', label: 'Goals', node: mod('goals', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our goals' }) },
      { id: 'habits', label: 'Habits', node: mod('habits', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our habits' }) },
      { id: 'tasks', label: 'Tasks', node: mod('tasks', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our tasks & chores' }) },
      { id: 'plans', label: 'Trips & plans', node: mod('travel', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our trips', rowFilter: openTrip, defaults: { status: 'planned' } }) },
      { id: 'memories', label: 'Memories', node: mod('journal', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our memories' }) },
      { id: 'notes', label: 'Notes', node: mod('notes', { lockedScope: 'shared', defaultVisibility: 'shared', heading: 'Our notes & lists' }) },
    ]} />
)

export const HealthSection = () => (
  <Section title="Health & Fitness" icon={ico(HeartPulse)} blurb="Workouts, sleep, weight, hydration — private by default."
    tabs={[
      { id: 'logs', label: 'Health logs', node: mod('health') },
      { id: 'habits', label: 'Habits', node: mod('habits') },
    ]} />
)

export const CareerSection = () => (
  <Section title="Career & Learning" icon={ico(Briefcase)} blurb="Skills, courses, certifications and where your work life is heading."
    tabs={[
      { id: 'plan', label: 'Learning & career plan', node: mod('career') },
      { id: 'goals', label: 'Career goals', node: mod('goals', { heading: 'Career & learning goals', rowFilter: careerGoal, defaults: { category: 'Career' } }) },
    ]} />
)

export const AimsSection = () => (
  <Section title="Life Aims" icon={ico(Compass)} blurb="The big things you want from life — goals and the places you want to go."
    tabs={[
      { id: 'goals', label: 'Goals', node: mod('goals') },
      { id: 'travel', label: 'Travel plans', node: mod('travel', { heading: 'Travel plans & bucket list', rowFilter: openTrip, defaults: { status: 'idea' }, blurb: 'Ideas, planned and booked trips. Once you’ve been, mark a trip “done” and it moves to Memories & Experiences.' }) },
    ]} />
)

export const HobbiesSection = () => (
  <Section title="Hobbies & Interests" icon={ico(Palette)} blurb="What lights you up outside of work."
    tabs={[{ id: 'hobbies', label: 'Hobbies', node: mod('hobbies') }]} />
)

export const MemoriesSection = () => (
  <Section title="Memories & Experiences" icon={ico(BookHeart)} blurb="Journal entries, trips you've taken and the photos that go with them."
    tabs={[
      { id: 'journal', label: 'Journal', node: mod('journal') },
      { id: 'trips', label: 'Trips taken', node: mod('travel', { heading: 'Trips taken', rowFilter: pastTrip, defaults: { status: 'done' }, blurb: 'Places you’ve been. Add photos to remember them.' }) },
    ]} />
)

export const MiscSection = () => (
  <Section title="Miscellaneous" icon={ico(Shapes)} blurb="Tasks, chores, lists and everything that doesn't fit elsewhere."
    tabs={[
      { id: 'tasks', label: 'Tasks & chores', node: mod('tasks') },
      { id: 'notes', label: 'Notes & lists', node: mod('notes') },
    ]} />
)

export function FinanceSection() {
  const [params, setParams] = useSearchParams()
  const fx = useFinanceData()
  // Tabs edit their own copies of the records, so refresh the shared finance data whenever the tab changes.
  const go = (id: string) => { fx.reload(); setParams({ tab: id }, { replace: true }) }
  const tabs: TabDef[] = [
    { id: 'overview', label: 'Overview', node: <WealthDashboard goTo={go} fx={fx} /> },
    { id: 'monthly', label: 'Monthly', node: <MonthlyTab fx={fx} /> },
    { id: 'loans', label: 'Loans', node: <LoansTab fx={fx} /> },
    { id: 'cards', label: 'Credit cards', node: <CardsTab fx={fx} /> },
    { id: 'savings', label: 'Savings goals', node: <SavingsTab fx={fx} /> },
    { id: 'holdings', label: 'Investments', node: mod('holdings', { hideCharts: true }) },
    { id: 'accounts', label: 'Cash & savings', node: mod('accounts', { hideCharts: true }) },
    { id: 'liabilities', label: 'Other debts', node: mod('liabilities', { hideCharts: true }) },
    { id: 'cashflow', label: 'Cash flow', node: mod('finance') },
  ]
  return (
    <div className="space-y-3">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Landmark className="h-6 w-6 text-rose-600" />Finances &amp; Wealth</h1>
        <p className="text-sm text-stone-500">Net worth, allocation, investments, savings, debt and cash flow. Private by default; share only what you choose.</p>
      </header>
      <Tabs tabs={tabs} selected={params.get('tab') ?? 'overview'} onSelect={go} />
    </div>
  )
}

