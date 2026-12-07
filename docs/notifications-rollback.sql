-- Optional rollback. This deletes ALL server notification history, settings
-- and renewed alert consent. Remove RADAR_NOTIFICATION_TOKEN from the app
-- Worker first, as described in NOTIFICATIONS_SETUP.md.
-- Do not remove the legacy push config, subscriptions or daily reports.
BEGIN;

DROP FUNCTION IF EXISTS public.radar_notification_push_claim(text,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.radar_studio_push_alert(text,uuid,text,text,text,text,timestamptz);
DROP FUNCTION IF EXISTS public.radar_notification_engine(text,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.radar_notification_server(text,uuid,text,jsonb,uuid);
DROP FUNCTION IF EXISTS public.radar_notifications_prune();

ALTER TABLE IF EXISTS radar_push_private.subscriptions
 DROP CONSTRAINT IF EXISTS radar_alert_keys_shape,
 DROP COLUMN IF EXISTS alert_keys,
 DROP COLUMN IF EXISTS alert_consented_at;

DROP TABLE IF EXISTS radar_notification_private.settings;
DROP TABLE IF EXISTS radar_notification_private.config;
DROP TABLE IF EXISTS public.radar_notifications;
DROP SCHEMA IF EXISTS radar_notification_private;

COMMIT;
