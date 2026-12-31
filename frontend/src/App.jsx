import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import api from "./services/api";

import Dashboard from "./pages/Dashboard";
import HostDetail from "./pages/HostDetail";
import MonitoringDisplay from "./pages/MonitoringDisplay";
import SectionPage from "./pages/SectionPage";
import Login from "./pages/Login";

function ProtectedRoute({ children }) {
  const [status, setStatus] = useState("checking");
  const navigate = useNavigate();
  useEffect(() => {
    api.get("/auth/me")
      .then(() => setStatus("authenticated"))
      .catch(() => setStatus("anonymous"));
  }, []);
  if (status === "checking") return <div className="min-h-screen bg-canvas" />;
  if (status === "anonymous") return <Navigate to="/login" replace state={{ from: window.location.pathname }} />;
  return children;
}

function App() {
  return (
    <div className="min-h-screen bg-canvas text-fg">
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/hosts" element={<ProtectedRoute><Dashboard view="hosts" /></ProtectedRoute>} />
        <Route path="/problems" element={<ProtectedRoute><SectionPage section="problems" /></ProtectedRoute>} />
        <Route path="/topology" element={<ProtectedRoute><SectionPage section="topology" /></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><SectionPage section="analytics" /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><SectionPage section="settings" /></ProtectedRoute>} />
        <Route path="/monitoring" element={<MonitoringDisplay />} />
        <Route path="/hosts/:hostid" element={<ProtectedRoute><HostDetail /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default App;
