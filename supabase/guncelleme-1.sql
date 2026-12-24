-- Var olan kurulum için güncelleme: Supabase > SQL Editor'de bir kez çalıştırın.
-- Etkinlik kodunu bilen herkese sınıftaki öğrenci adlarının gönderilmesini durdurur. Veri silmez.
create or replace function public.get_activity(p_code text)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'title', a.set->>'title', 'set', a.set)
  from activities a where a.code = upper(trim(p_code)) and not a.closed
$$;
