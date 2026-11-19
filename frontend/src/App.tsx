import { Routes, Route, Navigate, Link } from "react-router-dom";

import LoginPage from "./features/auth/LoginPage";
import ClientLoginPage from "./features/auth/ClientLoginPage";
import ProtectedRoute from "./features/auth/ProtectedRoute";
import AdminLayout from "./layouts/AdminLayout";

import ClientListPage from "./features/clients/pages/ClientListPage";
import ClientWorkspacePage from "./features/clients/pages/ClientWorkspacePage";
import CampaignListPage from "./features/campaigns/pages/CampaignListPage";
import AdminSyncDashboard from "./features/sync/pages/AdminSyncDashboard";
import AdminLeadManagementPage from "./features/leads/pages/AdminLeadManagementPage";
import ClientDashboardPage from "./features/client-portal/pages/ClientDashboardPage";

function NotFoundPage() {
  return (
    <div className="p-10 text-center">
      <h1 className="text-2xl font-bold">
        404 - Page Not Found
      </h1>

      <Link
        to="/login"
        className="mt-4 inline-block text-blue-600"
      >
        Return to Login
      </Link>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate to="/login" replace />}
      />

      <Route
        path="/login"
        element={<LoginPage />}
      />

      <Route
        path="/client/login"
        element={<ClientLoginPage />}
      />

      {/* Admin Portal */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRole="admin">
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={<ClientListPage />}
        />

        <Route
          path="clients"
          element={<Navigate to="/admin" replace />}
        />

        <Route
          path="clients/:id"
          element={<ClientWorkspacePage />}
        />

        <Route
          path="campaigns"
          element={<CampaignListPage />}
        />

        <Route
          path="leads"
          element={<AdminLeadManagementPage />}
        />

        <Route
          path="sync"
          element={<AdminSyncDashboard />}
        />
      </Route>

      {/* Client Portal */}
      <Route
        path="/client"
        element={
          <ProtectedRoute allowedRole="client">
            <ClientDashboardPage />
          </ProtectedRoute>
        }
      />

      {/* Not Found */}
      <Route
        path="*"
        element={<NotFoundPage />}
      />
    </Routes>
  );
}

export default App;