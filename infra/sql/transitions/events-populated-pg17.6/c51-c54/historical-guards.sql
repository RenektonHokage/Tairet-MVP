-- Protect the selected evidence and prevent bypass via a direct delivery writer.
CREATE FUNCTION access_transition_history.protect_obligation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE before_order uuid; after_order uuid; closed boolean; terminal boolean;
BEGIN
 IF TG_OP <> 'INSERT' THEN before_order:=OLD.order_id; END IF;
 IF TG_OP <> 'DELETE' THEN after_order:=NEW.order_id; END IF;
 SELECT EXISTS(SELECT FROM access_transition_history.terminal_receipts WHERE order_id IN(before_order,after_order)) INTO terminal;
 closed:=terminal OR EXISTS(SELECT FROM access_transition_history.email_holds
                   WHERE order_id IN(before_order,after_order) AND released_at IS NULL);
 IF closed THEN
   IF TG_TABLE_NAME='payment_attempts' AND NOT terminal THEN NULL;
   ELSIF TG_TABLE_NAME='access_entries' AND NOT terminal AND TG_OP='UPDATE' THEN
     IF (OLD.order_id,OLD.id,OLD.email_status,OLD.email_sent_at) IS DISTINCT FROM
        (NEW.order_id,NEW.id,NEW.email_status,NEW.email_sent_at) THEN
       RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical email obligation is administratively held';
     END IF;
   ELSIF terminal OR TG_OP<>'UPDATE' OR OLD IS DISTINCT FROM NEW THEN
     RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical obligation is closed to this writer';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;$guard$;

DO $install_guards$
DECLARE rel name;
BEGIN
 FOREACH rel IN ARRAY ARRAY['payment_attempts','access_entries','access_order_fulfillments',
                            'access_email_delivery_attempts','access_email_delivery_admissions'] LOOP
  EXECUTE format('CREATE TRIGGER events_historical_obligation_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I
    FOR EACH ROW EXECUTE FUNCTION access_transition_history.protect_obligation()',rel);
 END LOOP;
END;$install_guards$;

CREATE FUNCTION access_transition_history.protect_disposition() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $protect$
BEGIN
 IF TG_TABLE_NAME='email_holds' AND TG_OP='UPDATE' THEN
  IF (OLD.order_id,OLD.authorization_id,OLD.generation,OLD.facts_sha256,OLD.held_at) IS NOT DISTINCT FROM
     (NEW.order_id,NEW.authorization_id,NEW.generation,NEW.facts_sha256,NEW.held_at)
     AND OLD.released_at IS NULL AND NEW.released_at IS NOT NULL AND NEW.released_by=session_user
     AND session_user='postgres' AND current_user='postgres' AND NEW.release_reason IS NOT NULL
     AND current_setting('events_transition.release_order',true)=OLD.order_id::text THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Historical disposition is immutable outside explicit release';
END;$protect$;
DO $seal$
DECLARE rel name;
BEGIN
 FOREACH rel IN ARRAY ARRAY['terminal_receipts','email_holds'] LOOP
  EXECUTE format('CREATE TRIGGER seal_rows BEFORE INSERT OR UPDATE OR DELETE ON access_transition_history.%I
      FOR EACH ROW EXECUTE FUNCTION access_transition_history.protect_disposition()',rel);
  EXECUTE format('CREATE TRIGGER seal_truncate BEFORE TRUNCATE ON access_transition_history.%I
      FOR EACH STATEMENT EXECUTE FUNCTION access_transition_history.protect_disposition()',rel);
 END LOOP;
END;$seal$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA access_transition_history FROM PUBLIC,anon,authenticated,service_role;
