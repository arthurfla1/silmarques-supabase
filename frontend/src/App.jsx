import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { FamiliaProvider } from './context/contexts';
import { ProtectedRoute, DashboardPage } from './pages/DashboardPage';
import AppLayout from './pages/AppLayout';
import { LoginPage, SignupPage, ResetPasswordRequestPage, ResetPasswordFormPage, PendingApprovalPage } from './pages/AuthPages';
import {
  ContasPage, EstoquePage, ComprasPage, LimpezaPage, VeiculosPage,
  DocumentosPage, PatrimonioPage, FamiliaPage, RelatoriosPage,
} from './pages/ModulePages';

/** Rotas do app. Separado do main.jsx para poder ser testado (ver App.test.jsx). */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route path="/recuperar" element={<ResetPasswordRequestPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordFormPage />} />
      <Route path="/aguardando-aprovacao" element={<PendingApprovalPage />} />
      <Route path="/" element={
        <ProtectedRoute>
          <FamiliaProvider>
            <AppLayout />
          </FamiliaProvider>
        </ProtectedRoute>
      }>
        <Route index element={<DashboardPage />} />
        <Route path="contas" element={<ContasPage />} />
        <Route path="compras" element={<ComprasPage />} />
        <Route path="estoque" element={<EstoquePage />} />
        <Route path="limpeza" element={<LimpezaPage />} />
        <Route path="veiculos" element={<VeiculosPage />} />
        <Route path="documentos" element={<DocumentosPage />} />
        <Route path="patrimonio" element={<PatrimonioPage />} />
        <Route path="familia" element={<FamiliaPage />} />
        <Route path="relatorios" element={<RelatoriosPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
