-- Enable Cron and pg_net in the project. In Vault create nalssi_schedule_key
-- matching Vercel SCHEDULE_KEY, and nalssi_base_url containing the production origin.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('nalssi-morning','7,17,27,37,47 20 * * *',$job$
select net.http_post(
 url:=rtrim((select decrypted_secret from vault.decrypted_secrets where name='nalssi_base_url'),'/')||'/api/action?op=cron',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='nalssi_schedule_key')),
 body:='{}'::jsonb, timeout_milliseconds:=55000)
$job$);
