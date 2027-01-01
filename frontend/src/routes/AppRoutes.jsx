import { Navigate, Route, Routes } from 'react-router-dom';

import Layout from '../components/layout/Layout.jsx';
import DashboardLayout from '../components/layout/DashboardLayout.jsx';
import AdminLayout from '../components/layout/AdminLayout.jsx';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';

import Home from '../pages/Home.jsx';
import Login from '../pages/Login.jsx';
import Register from '../pages/Register.jsx';
import ForgotPassword from '../pages/ForgotPassword.jsx';
import ResetPassword from '../pages/ResetPassword.jsx';
import Dashboard from '../pages/Dashboard.jsx';
import Profile from '../pages/Profile.jsx';
import Opportunities from '../pages/Opportunities.jsx';
import Departments from '../pages/Departments.jsx';
import Pricing from '../pages/Pricing.jsx';
import Checkout from '../pages/Checkout.jsx';
import PaymentResult from '../pages/PaymentResult.jsx';
import Unauthorized from '../pages/Unauthorized.jsx';
import NotFound from '../pages/NotFound.jsx';
import Search from '../pages/Search.jsx';
import Standards from '../pages/Standards.jsx';
import TechnicalTools from '../pages/TechnicalTools.jsx';
import ToolDetail from '../pages/ToolDetail.jsx';
import ToolHistory from '../pages/ToolHistory.jsx';
import Projects from '../pages/Projects.jsx';
import ProjectDetail from '../pages/ProjectDetail.jsx';
import Notebook from '../pages/Notebook.jsx';
import UsefulLinks from '../pages/UsefulLinks.jsx';
import Safety from '../pages/Safety.jsx';
import ColleagueChat from '../pages/ColleagueChat.jsx';
import BillPayment from '../pages/BillPayment.jsx';
import Market from '../pages/Market.jsx';
import MarketProduct from '../pages/MarketProduct.jsx';
import MarketCart from '../pages/MarketCart.jsx';
import OrderPay from '../pages/market/OrderPay.jsx';
import InvoiceView from '../pages/market/InvoiceView.jsx';
import BuyerMarketOrders from '../pages/MarketOrders.jsx';
import UserOrders from '../pages/UserOrders.jsx';
import UserOrderDetail from '../pages/UserOrderDetail.jsx';
import UserTransactions from '../pages/UserTransactions.jsx';
import MarketPaymentResult from '../pages/MarketPaymentResult.jsx';
import Notifications from '../pages/Notifications.jsx';
import Subscription from '../pages/Subscription.jsx';

import AdminDashboard from '../pages/admin/AdminDashboard.jsx';
import Users from '../pages/admin/Users.jsx';
import Payments from '../pages/admin/Payments.jsx';
import Subscriptions from '../pages/admin/Subscriptions.jsx';
import Plans from '../pages/admin/Plans.jsx';
import AuditLogs from '../pages/admin/AuditLogs.jsx';
import AuthAttempts from '../pages/admin/AuthAttempts.jsx';
import Documents from '../pages/admin/Documents.jsx';
import MarketTaxRules from '../pages/admin/MarketTaxRules.jsx';
import MarketCategories from '../pages/admin/MarketCategories.jsx';
import SettingsCompany from '../pages/admin/SettingsCompany.jsx';
import MarketReports from '../pages/admin/MarketReports.jsx';
import MarketStores from '../pages/admin/MarketStores.jsx';
import MarketProductEditor from '../pages/admin/MarketProductEditor.jsx';
import AdminSellers from '../pages/admin/AdminSellers.jsx';
import AdminOrders from '../pages/admin/AdminOrders.jsx';
import AdminProducts from '../pages/admin/AdminProducts.jsx';
import AdminSettlements from '../pages/admin/AdminSettlements.jsx';
import MarketOrders from '../pages/admin/MarketOrders.jsx';
import MarketSettings from '../pages/admin/MarketSettings.jsx';
import Services from '../pages/admin/Services.jsx';
import SafetyMessages from '../pages/admin/SafetyMessages.jsx';
import JobAds from '../pages/admin/JobAds.jsx';
import PublicChatMembers from '../pages/admin/PublicChatMembers.jsx';
import Tickets from '../pages/admin/Tickets.jsx';
import UserTickets from '../pages/Tickets.jsx';

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN'];

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/payment/result" element={<PaymentResult />} />
        <Route path="/market/payment-result" element={<MarketPaymentResult />} />
        <Route path="/unauthorized" element={<Unauthorized />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/store" element={<Navigate to="/market" replace />} />
          <Route path="/seller/products" element={<Navigate to="/market" replace />} />
          <Route path="/seller/orders" element={<Navigate to="/market" replace />} />
          <Route path="/seller/apply" element={<Navigate to="/market" replace />} />
          <Route path="/checkout" element={<Navigate to="/pricing" replace />} />
          <Route path="/checkout/:planId" element={<Checkout />} />

          <Route path="/search" element={<Search />} />
          <Route path="/standards" element={<Standards />} />
          <Route path="/tools" element={<TechnicalTools />} />
          <Route path="/tools/history" element={<ToolHistory />} />
          <Route path="/tools/:id" element={<ToolDetail />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/notebook" element={<Navigate to="/projects" replace />} />
          <Route path="/useful-links" element={<UsefulLinks />} />
          <Route path="/opportunities" element={<Opportunities />} />
          <Route path="/departments" element={<Departments />} />
          <Route path="/safety" element={<Safety />} />
          <Route path="/chat" element={<ColleagueChat />} />
          <Route path="/bill-payment" element={<BillPayment />} />

          <Route path="/market" element={<Market />} />
          <Route path="/market/cart" element={<MarketCart />} />
          <Route path="/market/orders/:id/pay" element={<OrderPay />} />
          <Route path="/market/orders/:id/invoice" element={<InvoiceView />} />
          <Route path="/market/orders" element={<BuyerMarketOrders />} />
          <Route path="/user/orders" element={<UserOrders />} />
          <Route path="/user/orders/:id" element={<UserOrderDetail />} />
          <Route path="/user/transactions" element={<UserTransactions />} />
          <Route path="/market/products/:id" element={<MarketProduct />} />

          <Route path="/notifications" element={<Notifications />} />
          <Route path="/tickets" element={<UserTickets />} />
          <Route path="/subscription" element={<Subscription />} />
          <Route path="/settings" element={<Navigate to="/profile" replace />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={ADMIN_ROLES} />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/admin/subscriptions" element={<Subscriptions />} />
          <Route path="/admin/plans" element={<Plans />} />
          <Route path="/admin/payments" element={<Payments />} />
          <Route path="/admin/audit-logs" element={<AuditLogs />} />
          <Route path="/admin/auth-attempts" element={<AuthAttempts />} />
          <Route path="/admin/documents" element={<Documents />} />
          <Route path="/admin/market" element={<MarketStores />} />
          <Route path="/admin/market/products" element={<MarketProductEditor />} />
          <Route path="/admin/market/orders" element={<MarketOrders />} />
          <Route path="/admin/tax-rules" element={<MarketTaxRules />} />
          <Route path="/admin/reports" element={<MarketReports />} />
          <Route path="/admin/categories" element={<MarketCategories />} />
          <Route path="/admin/market/categories" element={<MarketCategories />} />
          <Route path="/admin/company-settings" element={<SettingsCompany />} />
          <Route path="/admin/sellers" element={<AdminSellers />} />
          <Route path="/admin/orders" element={<AdminOrders />} />
          <Route path="/admin/products" element={<AdminProducts />} />
          <Route path="/admin/settlements" element={<AdminSettlements />} />
          <Route path="/seller/settlements" element={<Navigate to="/market" replace />} />
          <Route path="/admin/settings" element={<MarketSettings />} />
          <Route path="/admin/safety-messages" element={<SafetyMessages />} />
          <Route path="/admin/job-ads" element={<JobAds />} />
          <Route path="/admin/chat-members" element={<PublicChatMembers />} />
          <Route path="/admin/tickets" element={<Tickets />} />
          <Route path="/admin/services" element={<Services />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default AppRoutes;
