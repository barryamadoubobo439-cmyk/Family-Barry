-- Les fonctions qui renvoient une table ont des colonnes de sortie (id, status…) homonymes
-- des colonnes lues : on indique à PL/pgSQL de privilégier les colonnes des tables.
do $$
declare
  fn text;
  d text;
begin
  foreach fn in array array['public.founder_users(text, text, int, int)', 'public.founder_families(text)',
                            'public.founder_reports(text)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    if position('#variable_conflict' in d) = 0 then
      execute replace(d, 'AS $function$', E'AS $function$\n#variable_conflict use_column');
    end if;
  end loop;
end $$;
