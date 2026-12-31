begin;
-- Store one deck per send request so retries keep the exact same attachment.
alter table public.reports add column presentation_base64 text;
alter table public.manual_report_requests add column presentation_base64 text;

-- A fresh manual send uses the current ledger, while retrying the same request
-- continues to use the snapshot captured for that request.
create or replace function public.prepare_manual_report(p_household uuid,p_month date,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_month date; r public.reports%rowtype; job public.manual_report_requests%rowtype; snapshot jsonb;
begin
 select date_trunc('month',now() at time zone timezone)::date into strict current_month from public.households where id=p_household;
 if p_request is null or p_month is null or p_month<>date_trunc('month',p_month)::date
    or p_month>current_month or p_month<date '1900-01-01' then raise exception 'Choose a current or past report month'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_household::text||p_month::text,0));
 select * into r from public.reports where household_id=p_household and month=p_month for update;
 select * into job from public.manual_report_requests where id=p_request;
 if found then
   if job.report_id is distinct from r.id then raise exception 'Send request does not match this household and month'; end if;
 else
   snapshot:=hh_private.report_stats(p_household,p_month);
   if r.id is null then
     insert into public.reports(household_id,month,stats,automatic_snapshot) values(p_household,p_month,snapshot,false) returning * into r;
   else
     update public.reports set stats=snapshot where id=r.id returning * into r;
   end if;
   insert into public.manual_report_requests(id,report_id,stats,recipients)
     select p_request,r.id,snapshot,array(select email from public.report_recipients where household_id=p_household order by email)
     returning * into job;
 end if;
 return jsonb_build_object('status',case when job.completed_at is null then 'claimed'
   when cardinality(job.recipients)=0 then 'saved' else 'already_sent' end,
   'id',job.report_id,'stats',job.stats,'recipients',job.recipients);
end $$;
commit;
