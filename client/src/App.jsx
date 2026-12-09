import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LocationProvider } from './context/LocationContext';
import { ToastProvider } from './context/ToastContext';
import ToastContainer from './components/ToastContainer';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import BillingPage from './modules/billing/BillingPage';
import DoctorDeskPage from './modules/doctor/DoctorDeskPage';
import DischargeSummaryPage from './modules/doctor/DischargeSummaryPage';
import OpdPage from './modules/opd/OpdPage';
import IpdPage from './modules/ipd/IpdPage';
import NursingPage from './modules/nursing/NursingPage';
import PharmacyPage from './modules/pharmacy/PharmacyPage';
import OtPage from './modules/ot/OtPage';
import RisPage from './modules/ris/RisPage';
import LisPage from './modules/lis/LisPage';
import EmrPage from './modules/emr/EmrPage';
import AdminPage from './modules/admin/AdminPage';
import MailHelpdeskPage from './modules/mailHelpdesk/MailHelpdeskPage';

function ProtectedRoute({ children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/billing"
                element={
                  <ProtectedRoute>
                    <BillingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute>
                    <DoctorDeskPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/discharge-summary" element={<ProtectedRoute><DischargeSummaryPage /></ProtectedRoute>} />
              <Route path="/discharge_summary" element={<ProtectedRoute><DischargeSummaryPage /></ProtectedRoute>} />
              <Route
                path="/opd"
                element={
                  <ProtectedRoute>
                    <OpdPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ipd"
                element={
                  <ProtectedRoute>
                    <IpdPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/nursing"
                element={
                  <ProtectedRoute>
                    <NursingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pharmacy"
                element={
                  <ProtectedRoute>
                    <PharmacyPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/ot" element={<ProtectedRoute><OtPage /></ProtectedRoute>} />
              <Route path="/ris" element={<ProtectedRoute><RisPage /></ProtectedRoute>} />
              <Route path="/lis" element={<ProtectedRoute><LisPage /></ProtectedRoute>} />
              <Route path="/emr" element={<ProtectedRoute><EmrPage /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
              <Route path="/mail-helpdesk" element={<ProtectedRoute><MailHelpdeskPage /></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
          <ToastContainer />
        </ToastProvider>
      </LocationProvider>
    </AuthProvider>
  );
}
