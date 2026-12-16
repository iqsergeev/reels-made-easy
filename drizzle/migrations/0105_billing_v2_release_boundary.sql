-- Read-only cohort gate for the isolated v2 release. Existing rows are not changed.
CREATE FUNCTION public.read_billing_v2_release_member(p_user_id uuid, p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid := p_user_id;
  v_profile public.profiles%ROWTYPE;
  v_account public.billing_v2_accounts%ROWTYPE;
  v_trial_successful integer;
  v_trial_reserved integer;
  v_trial_enabled boolean;
BEGIN
  IF (p_user_id IS NULL) = (p_email IS NULL) THEN RETURN '"unknown"'::jsonb; END IF;
  IF p_email IS NOT NULL THEN
    SELECT CASE WHEN count(*) = 1 THEN min(id::text)::uuid END INTO v_id
      FROM auth.users WHERE lower(email) = lower(btrim(p_email));
  END IF;
  IF v_id IS NULL THEN RETURN '"unknown"'::jsonb; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_id;
  IF NOT FOUND THEN RETURN '"unknown"'::jsonb; END IF;

  SELECT * INTO v_account FROM public.billing_v2_accounts WHERE user_id = v_id;
  -- Old paid, expired, cancelled or uncertain contracts are never migrated.
  -- If an already-paid v2 row also has legacy evidence, reconcile both contracts.
  IF v_profile.subscription_status <> 'demo' OR v_profile.lava_contract_id IS NOT NULL
    OR v_profile.subscription_expires_at IS NOT NULL OR v_profile.lava_event_at IS NOT NULL
  THEN
    RETURN CASE WHEN v_account.version > 0 THEN '"unknown"'::jsonb ELSE '"legacy"'::jsonb END;
  END IF;
  -- Enrollment is explicit. Never infer v2 merely from a demo or a missing row.
  IF v_account.user_id IS NULL THEN RETURN '"legacy"'::jsonb; END IF;

  SELECT trial_enabled AND trial_admission_enabled INTO v_trial_enabled
    FROM public.billing_v2_switch WHERE singleton AND enabled;
  IF NOT FOUND THEN RETURN '"unavailable"'::jsonb; END IF;
  SELECT count(*)::integer INTO v_trial_successful
    FROM public.billing_v2_trial_outputs o JOIN public.billing_v2_trial_jobs j
      ON j.batch_id = o.batch_id WHERE j.user_id = v_id;
  -- Successful outputs of a partly-completed reservation are already counted.
  SELECT coalesce(sum(cardinality(j.asset_ids) -
    (SELECT count(*) FROM public.billing_v2_trial_outputs o WHERE o.batch_id = j.batch_id)), 0)::integer
    INTO v_trial_reserved FROM public.billing_v2_trial_jobs j
    WHERE j.user_id = v_id AND j.state = 'reserved';
  RETURN jsonb_build_object(
    'user_id', v_id, 'plan', v_account.plan, 'version', v_account.version,
    'start_ms', v_account.period_start_ms, 'end_ms', v_account.period_end_ms,
    'balance', v_account.credit_balance, 'allowance', v_account.credit_grant,
    'trial_enabled', v_trial_enabled, 'trial_successful', v_trial_successful, 'trial_reserved', v_trial_reserved
  );
END;
$$;
REVOKE ALL ON FUNCTION public.read_billing_v2_release_member(uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.read_billing_v2_release_member(uuid,text) TO service_role;
