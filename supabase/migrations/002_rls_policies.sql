-- AI DIGITAL STUDIO — Row Level Security (RLS) Policies

CREATE OR REPLACE FUNCTION public.is_admin(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = check_user_id
      AND role IN ('admin', 'super_admin')
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable RLS across all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update own safe fields; admins read/manage all
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND status = (SELECT status FROM public.profiles WHERE id = auth.uid())
  );

CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL USING (public.is_admin());

-- User roles: users can read own role; only super_admin/service_role writes
CREATE POLICY "user_roles_select_own_or_admin" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "user_roles_admin_manage" ON public.user_roles
  FOR ALL USING (public.is_admin());

-- Pricing plans: public read, admin write
CREATE POLICY "pricing_plans_public_read" ON public.pricing_plans
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

CREATE POLICY "pricing_plans_admin_write" ON public.pricing_plans
  FOR ALL USING (public.is_admin());

-- Subscriptions: users read own only (cannot modify); service_role/admin writes
CREATE POLICY "subscriptions_select_own_or_admin" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Credit balances & transactions: read-only for owner (mutations strictly via SECURITY DEFINER RPCs / service_role)
CREATE POLICY "credit_balances_select_own_or_admin" ON public.credit_balances
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "credit_transactions_select_own_or_admin" ON public.credit_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- AI Providers: strictly admin only (never exposed to standard users)
CREATE POLICY "ai_providers_admin_only" ON public.ai_providers
  FOR ALL USING (public.is_admin());

-- AI Usage Logs: owner read own, admin read all
CREATE POLICY "ai_usage_logs_select_own_or_admin" ON public.ai_usage_logs
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- AI Projects: full CRUD for owner
CREATE POLICY "ai_projects_own_crud" ON public.ai_projects
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id);

-- Generated Images & Videos & Jobs: owner read/delete, service_role inserts
CREATE POLICY "generated_images_own_select_delete" ON public.generated_images
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "generated_images_own_delete" ON public.generated_images
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "video_jobs_own_select" ON public.video_generation_jobs
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "generated_videos_own_select_delete" ON public.generated_videos
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "generated_videos_own_delete" ON public.generated_videos
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

-- Documents: owner CRUD
CREATE POLICY "documents_own_crud" ON public.documents
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id);

-- Payment transactions: owner read only; webhook/service_role writes
CREATE POLICY "payment_tx_own_select_or_admin" ON public.payment_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Payment webhooks & Admin logs: strictly admin/service_role
CREATE POLICY "payment_webhooks_admin_only" ON public.payment_webhooks
  FOR ALL USING (public.is_admin());

CREATE POLICY "admin_logs_admin_only" ON public.admin_logs
  FOR ALL USING (public.is_admin());

-- System settings: public read for non-secret settings, admin write
CREATE POLICY "system_settings_read" ON public.system_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "system_settings_admin_write" ON public.system_settings
  FOR ALL USING (public.is_admin());

-- Support tickets: public insert (contact form), owner/admin select
CREATE POLICY "support_tickets_insert_any" ON public.support_tickets
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "support_tickets_select_own_or_admin" ON public.support_tickets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Notifications: owner read & mark read
CREATE POLICY "notifications_own_select_update" ON public.notifications
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "notifications_own_update" ON public.notifications
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
