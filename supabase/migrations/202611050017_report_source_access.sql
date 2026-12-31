begin;
-- Bypassing RLS does not itself grant table SELECT privileges. The server-side
-- monthly report worker must read the source entries for its presentation.
grant select on public.categories,public.expenses to service_role;
commit;
