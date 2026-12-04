import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import theme from './theme/theme';
import BreakpointsProvider from './providers/BreakpointsProvider';
import MainLayout from './layouts/main-layout';
import AuthLayout from './layouts/auth-layout';
import Dashboard from './pages/Dashboard';
import Ingredients from './pages/Ingredients';
import SalesEntry from './pages/SalesEntry';
import SalesHistory from './pages/SalesHistory';
import Predictions from './pages/Predictions';
import Orders from './pages/Orders';
import StoreManagement from './pages/admin/StoreManagement';
import MenuManagement from './pages/MenuManagement';
import Stats from './pages/admin/Stats';
import AdminOrders from './pages/admin/AdminOrders';
import POS from './pages/POS';
import Login from './pages/auth/Login';
import Signup from './pages/auth/Signup';
import DeliveryDriver from './pages/DeliveryDriver';
import WastePrediction from './pages/WastePrediction';
import DonationHistory from './pages/DonationHistory';
import AgentInbox from './pages/AgentInbox';
import StaffList from './pages/StaffList';
import StaffAttendance from './pages/StaffAttendance';
import AgentCenter from './pages/AgentCenter';
import { useAuth } from './hooks/useAuth';
import { ConfirmProvider } from './hooks/useConfirm';

function App() {
  const { user, login, logout, isLoggedIn } = useAuth();

  const ProtectedRoute = ({ children, role }: { children: React.ReactNode, role?: string }) => {
    if (!isLoggedIn) return <Navigate to="/login" replace />;
    if (role && user?.role !== role) return <Navigate to="/" replace />;
    return <MainLayout role={user?.role || 'OWNER'} onLogout={logout}>{children}</MainLayout>;
  };

  const PublicRoute = ({ children }: { children: React.ReactNode }) => {
    if (isLoggedIn && user) return <Navigate to="/" replace />;
    return <AuthLayout>{children}</AuthLayout>;
  };

  return (
    <ThemeProvider theme={theme}>
      <ConfirmProvider>
      <BreakpointsProvider>
        <CssBaseline />
        <Router>
          <Routes>
            <Route path="/login" element={<PublicRoute><Login onLogin={login} /></PublicRoute>} />
            <Route path="/signup" element={<PublicRoute><Signup /></PublicRoute>} />
            {/* /driver/group/:groupToken (DeliveryDriverGroup) 은 백엔드 그룹 배송 API 가 없어 임시로 숨김 */}
            <Route path="/driver/:token" element={<DeliveryDriver />} />

            <Route path="/" element={
              <ProtectedRoute>
                <Dashboard user={user} />
              </ProtectedRoute>
            } />

            <Route path="/inventory" element={
              <ProtectedRoute role="OWNER">
                <Ingredients user={user} />
              </ProtectedRoute>
            } />
            {/* 식자재 목록은 재고 현황으로 합쳤다 (예전 주소로 들어와도 같은 화면) */}
            <Route path="/ingredients" element={<Navigate to="/inventory" replace />} />

            <Route path="/orders" element={
              <ProtectedRoute role="OWNER">
                <Orders user={user} />
              </ProtectedRoute>
            } />

            <Route path="/sales" element={
              <ProtectedRoute role="OWNER">
                <SalesEntry user={user} />
              </ProtectedRoute>
            } />

            <Route path="/sales/history" element={
              <ProtectedRoute role="OWNER">
                <SalesHistory user={user} />
              </ProtectedRoute>
            } />

            <Route path="/pos" element={
              <ProtectedRoute role="OWNER">
                <POS user={user} />
              </ProtectedRoute>
            } />

            <Route path="/predictions" element={
              <ProtectedRoute role="OWNER">
                <Predictions user={user} />
              </ProtectedRoute>
            } />



            <Route path="/menus" element={
              <ProtectedRoute role="OWNER">
                <MenuManagement user={user} />
              </ProtectedRoute>
            } />

            <Route path="/waste-prediction" element={
              <ProtectedRoute role="OWNER">
                <WastePrediction user={user} />
              </ProtectedRoute>
            } />

            <Route path="/donations" element={
              <ProtectedRoute role="OWNER">
                <DonationHistory user={user} />
              </ProtectedRoute>
            } />

            <Route path="/staff" element={
              <ProtectedRoute role="OWNER">
                <StaffList user={user} />
              </ProtectedRoute>
            } />

            <Route path="/staff/attendance" element={
              <ProtectedRoute role="OWNER">
                <StaffAttendance user={user} />
              </ProtectedRoute>
            } />

            {/* AI 에이전트 센터: 점주(자기 매장)·본사(전 매장) 공용 */}
            <Route path="/agents" element={
              <ProtectedRoute>
                <AgentCenter user={user} />
              </ProtectedRoute>
            } />

            {/* AI 승인함: 점주(자기 매장)·본사(전 매장) 공용 */}
            <Route path="/agent-inbox" element={
              <ProtectedRoute>
                <AgentInbox user={user} />
              </ProtectedRoute>
            } />

            {/* HQ Admin Routes */}
            <Route path="/admin/stores" element={
              <ProtectedRoute role="HQ_ADMIN">
                <StoreManagement />
              </ProtectedRoute>
            } />

            <Route path="/admin/stats" element={
              <ProtectedRoute role="HQ_ADMIN">
                <Stats />
              </ProtectedRoute>
            } />

            <Route path="/admin/orders" element={
              <ProtectedRoute role="HQ_ADMIN">
                <AdminOrders />
              </ProtectedRoute>
            } />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </BreakpointsProvider>
      </ConfirmProvider>
    </ThemeProvider>
  );
}

export default App;
