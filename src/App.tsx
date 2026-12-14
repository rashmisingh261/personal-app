import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { setupError } from './data'
import { Layout } from './components/Layout'
import { Spinner, ToastProvider } from './components/ui'
import { Dashboard } from './pages/Dashboard'
import { Login } from './pages/Login'
import { Onboarding } from './pages/Onboarding'
import { Settings } from './pages/Settings'
import { SetupRequired } from './pages/SetupRequired'
import { AimsSection, CareerSection, FinanceSection, HealthSection, HobbiesSection, MemoriesSection, MiscSection, MySpace, OurSpace } from './pages/sections'

function Gate() {
  const { session, loading } = useAuth()
  if (loading) return <Spinner label="Loading your life…" />
  if (!session) return <Login />
  if (!session.household) return <Onboarding />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="my-space" element={<MySpace />} />
        <Route path="our-space" element={<OurSpace />} />
        <Route path="health" element={<HealthSection />} />
        <Route path="career" element={<CareerSection />} />
        <Route path="finance" element={<FinanceSection />} />
        <Route path="aims" element={<AimsSection />} />
        <Route path="hobbies" element={<HobbiesSection />} />
        <Route path="memories" element={<MemoriesSection />} />
        <Route path="misc" element={<MiscSection />} />
        <Route path="settings" element={<Settings />} />
        {/* old v1 URLs */}
        <Route path="goals" element={<Navigate to="/aims" replace />} />
        <Route path="habits" element={<Navigate to="/health?tab=habits" replace />} />
        <Route path="tasks" element={<Navigate to="/misc" replace />} />
        <Route path="travel" element={<Navigate to="/aims?tab=travel" replace />} />
        <Route path="journal" element={<Navigate to="/memories" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (setupError) return <SetupRequired error={setupError} />
  return (
    <BrowserRouter>
      <AuthProvider><ToastProvider><Gate /></ToastProvider></AuthProvider>
    </BrowserRouter>
  )
}
