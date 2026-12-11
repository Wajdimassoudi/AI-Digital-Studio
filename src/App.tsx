import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketingLayout } from './components/layout/MarketingLayout';
import { StudioShell } from './components/layout/StudioShell';
import { CvMakerTool } from './components/tools/CvMakerTool';
import { DocumentAssistantTool } from './components/tools/DocumentAssistantTool';
import { ImageGeneratorTool } from './components/tools/ImageGeneratorTool';
import { TextToolsSuite } from './components/tools/TextToolsSuite';
import { VideoGeneratorTool } from './components/tools/VideoGeneratorTool';
import { StudioProvider, useStudio } from './context/StudioContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import {
  AboutPage,
  AiToolsPage,
  ContactPage,
  FeaturesPage,
  LegalPage,
  PricingPage,
} from './pages/MarketingPages';
import { UserDashboardPage } from './pages/UserDashboardPage';

function WorkspaceRouter() {
  const { activeToolTab } = useStudio();
  if (activeToolTab === 'writer' || activeToolTab === 'translator' || activeToolTab === 'social' || activeToolTab === 'email') {
    return <TextToolsSuite toolId={activeToolTab} />;
  }
  if (activeToolTab === 'cv') return <CvMakerTool />;
  if (activeToolTab === 'document') return <DocumentAssistantTool />;
  if (activeToolTab === 'image') return <ImageGeneratorTool />;
  return <VideoGeneratorTool />;
}

function StudioAppContent() {
  const { route, user } = useStudio();

  // Protected App Views
  if (route === '/workspace' || route === '/dashboard' || route === '/admin') {
    if (!user) {
      return (
        <MarketingLayout>
          <LoginPage />
        </MarketingLayout>
      );
    }
    if (route === '/admin') {
      if (user.role !== 'admin' && user.role !== 'super_admin') {
        return (
          <StudioShell title="Personal Dashboard">
            <UserDashboardPage />
          </StudioShell>
        );
      }
      return (
        <StudioShell title="Super-Admin Console">
          <AdminDashboardPage />
        </StudioShell>
      );
    }
    if (route === '/dashboard') {
      return (
        <StudioShell title="Personal Dashboard">
          <UserDashboardPage />
        </StudioShell>
      );
    }
    return (
      <StudioShell title="AI Studio Workspace">
        <WorkspaceRouter />
      </StudioShell>
    );
  }

  // Public & Auth Website Pages (12 total routes)
  return (
    <MarketingLayout>
      {route === '/' && <HomePage />}
      {route === '/features' && <FeaturesPage />}
      {route === '/tools' && <AiToolsPage />}
      {route === '/pricing' && <PricingPage />}
      {route === '/about' && <AboutPage />}
      {route === '/contact' && <ContactPage />}
      {route === '/login' && <LoginPage />}
      {route === '/register' && <RegisterPage />}
      {route === '/forgot-password' && <ForgotPasswordPage />}
      {route === '/privacy' && <LegalPage doc="privacy" />}
      {route === '/terms' && <LegalPage doc="terms" />}
      {route === '/refund' && <LegalPage doc="refund" />}
    </MarketingLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioProvider>
        <StudioAppContent />
      </StudioProvider>
    </ErrorBoundary>
  );
}
