import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { LanguageProvider } from '@/lib/i18n';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import ScrollToTop from './components/ScrollToTop';
import AppLayout from '@/components/AppLayout';
import Oggi from '@/pages/Oggi';
import ActivityDetail from '@/pages/ActivityDetail';
import ObiettiviRanking from '@/pages/ObiettiviRanking';
import Agenda from '@/pages/Agenda';
import FocusTime from '@/pages/FocusTime';
import Focusy from '@/pages/Focusy';
import Profilo from '@/pages/Profilo';
import HeroCard from '@/pages/HeroCard';
import AutoActivityDetail from '@/pages/AutoActivityDetail';
import GymTracker from '@/pages/GymTracker';
import RemoveAdsSuccess from '@/pages/RemoveAdsSuccess';
import BodyFuel from '@/pages/BodyFuel';
import Lezioni from '@/pages/Lezioni';
import Workspace from '@/pages/Workspace';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import ProtectedRoute from '@/components/ProtectedRoute';
import WorkWithUs from '@/pages/WorkWithUs';
import InviteFriends from '@/pages/InviteFriends';
import Admin from '@/pages/Admin';
import DreamFunctionality from '@/pages/DreamFunctionality';
import Landing from '@/pages/Landing';
import Welcome from '@/pages/Welcome';
import About from '@/pages/About';
import Contact from '@/pages/Contact';
import Privacy from '@/pages/Privacy';
import Terms from '@/pages/Terms';
import DeleteAccount from '@/pages/DeleteAccount';
import { Navigate, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { initCapacitor } from '@/lib/capacitorInit';
// Add page imports here

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    initCapacitor(navigate);
  }, [navigate]);

  // Show loading spinner while checking auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Always render routes — public routes (login/register/etc) are always accessible,
  // ProtectedRoute handles auth gating with SPA navigation (no full page reload)
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/about" element={<About />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/delete-account" element={<DeleteAccount />} />
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/" replace />} />}>
      <Route element={<AppLayout />}>
        <Route path="/home" element={<Oggi />} />
        <Route path="/abitudini" element={<Navigate to="/home" replace />} />
        <Route path="/attivita/:id" element={<ActivityDetail />} />
        <Route path="/abitudine/:id" element={<AutoActivityDetail />} />
        <Route path="/attivita" element={<Navigate to="/home" replace />} />
        <Route path="/riepilogo" element={<Navigate to="/home" replace />} />
        <Route path="/obiettivi" element={<ObiettiviRanking />} />
        <Route path="/agenda" element={<Agenda />} />
        <Route path="/focus" element={<FocusTime />} />
        <Route path="/focusy" element={<Focusy />} />
        <Route path="/gym" element={<GymTracker />} />
        <Route path="/statistiche" element={<Navigate to="/obiettivi?tab=lifestats" replace />} />
        <Route path="/profilo" element={<Profilo />} />
        <Route path="/hero" element={<HeroCard />} />
        <Route path="/remove-ads-success" element={<RemoveAdsSuccess />} />
        <Route path="/body-fuel" element={<BodyFuel />} />
        <Route path="/lezioni" element={<Lezioni />} />
        <Route path="/workspace" element={<Workspace />} />
        <Route path="/work-with-us" element={<WorkWithUs />} />
        <Route path="/invita" element={<InviteFriends />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/dream" element={<DreamFunctionality />} />
      </Route>
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <LanguageProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
      </LanguageProvider>
    </AuthProvider>
  )
}

export default App