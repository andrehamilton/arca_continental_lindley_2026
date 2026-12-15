-- Refresh legacy IDs for staff who already have a Supabase Auth account.
-- Staff rows without a linked Auth account are left unchanged because they
-- cannot sign in until an account and PIN are created for them.
do $$
declare
  staff_row record;
  surname_words text[];
  given_words text[];
  surname_code text;
  given_code text;
  candidate text;
  attempts integer;
  number_part integer;
  normalized_surname text;
  normalized_given text;
begin
  for staff_row in
    select id, first_name, last_name, login_id, auth_user_id
    from public.staff
    where auth_user_id is not null
      and (login_id is null or login_id !~ '^ACL-[A-Z]{2}-[A-Z]{2}-[0-9]{3}$')
  loop
    normalized_surname := translate(
      lower(coalesce(nullif(trim(staff_row.last_name), ''), staff_row.first_name)),
      'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'
    );
    normalized_given := translate(
      lower(coalesce(staff_row.first_name, '')),
      'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'
    );

    select array_agg(word order by ordinal)
      into surname_words
      from regexp_split_to_table(normalized_surname, '\s+') with ordinality as parts(word, ordinal)
      where word <> '' and word not in ('de', 'del', 'la', 'las', 'los', 'y');
    select array_agg(word order by ordinal)
      into given_words
      from regexp_split_to_table(normalized_given, '\s+') with ordinality as parts(word, ordinal)
      where word <> '' and word not in ('de', 'del', 'la', 'las', 'los', 'y');

    if coalesce(array_length(surname_words, 1), 0) > 1 then
      surname_code := upper(left(surname_words[1], 1) || left(surname_words[2], 1));
    else
      surname_code := upper(left(coalesce(surname_words[1], 'xx'), 2));
    end if;
    if coalesce(array_length(given_words, 1), 0) > 1 then
      given_code := upper(left(given_words[1], 1) || left(given_words[2], 1));
    else
      given_code := upper(left(coalesce(given_words[1], 'xx'), 2));
    end if;
    surname_code := rpad(surname_code, 2, 'X');
    given_code := rpad(given_code, 2, 'X');

    candidate := null;
    for attempts in 1..1000 loop
      number_part := 100 + floor(random() * 900)::integer;
      candidate := 'ACL-' || surname_code || '-' || given_code || '-' || number_part::text;
      exit when not exists (select 1 from public.staff where login_id = candidate and id <> staff_row.id);
      candidate := null;
    end loop;
    if candidate is null then
      raise exception 'Unable to generate a unique staff ID for %', staff_row.id;
    end if;

    update public.staff set login_id = candidate where id = staff_row.id;
    update auth.users
      set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{login_id}', to_jsonb(candidate), true)
      where id = staff_row.auth_user_id;
  end loop;
end;
$$;
