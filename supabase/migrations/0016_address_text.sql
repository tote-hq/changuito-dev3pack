-- Addresses are plain text on every column, and network_id accepts devnet.
--
-- 0011 now creates wallet.address as text, so a clean clone never needs the
-- stellar_address domain. A database that already applied the old 0011 still
-- has that column typed as the domain, and 0001–0008 still create the other
-- address columns as the domain. 0013 then renames shared_card_member.address
-- to allowlist.user_id and republishes the old name as a view, so the columns
-- this file has to touch are whatever the catalog says they are now, not the
-- names they were created with.
--
-- The demo database already matches the end state (address columns are text,
-- the domain is gone, and network_id allows devnet) because of a 0005_solana
-- migration that is not in this repo. Every step below checks the catalog
-- first and does nothing when that shape is already there. No address value
-- is rewritten: a domain over text is already text.
--
-- The runner wraps this file in one transaction. Do not add BEGIN/COMMIT.

-- 1. Columns still typed as public.stellar_address become text.
--
-- ALTER TYPE refuses while a view rule depends on the column (0013's
-- shared_card_member view). Record those views and their triggers from the
-- catalog, drop the views, change the table columns, then recreate both.
-- A database with no such column leaves its views where they are.
do $address_text$
declare
  rel record;
  col record;
  trig record;
  view_sql text[] := '{}'::text[];
  trigger_sql text[] := '{}'::text[];
  stmt text;
  i int;
begin
  if to_regtype('public.stellar_address') is null then
    return;
  end if;

  for rel in
    with dependents as (
      select c.oid, 0 as depth
        from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        join pg_type t on t.oid = a.atttypid
        join pg_namespace tn on tn.oid = t.typnamespace
       where n.nspname = 'public'
         and c.relkind = 'v'
         and t.typname = 'stellar_address'
         and tn.nspname = 'public'
         and a.attnum > 0
         and not a.attisdropped
      union
      select v.oid, 0
        from pg_depend d
        join pg_rewrite rw on rw.oid = d.objid
        join pg_class v on v.oid = rw.ev_class
        join pg_namespace vn on vn.oid = v.relnamespace
        join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
        join pg_type t on t.oid = a.atttypid
        join pg_namespace tn on tn.oid = t.typnamespace
       where d.classid = 'pg_rewrite'::regclass
         and d.refobjsubid > 0
         and v.relkind = 'v'
         and vn.nspname = 'public'
         and t.typname = 'stellar_address'
         and tn.nspname = 'public'
         and a.attnum > 0
         and not a.attisdropped
    )
    select c.oid,
           n.nspname,
           c.relname,
           pg_get_viewdef(c.oid, true) as def,
           min(dependents.depth) as depth
      from dependents
      join pg_class c on c.oid = dependents.oid
      join pg_namespace n on n.oid = c.relnamespace
     group by c.oid, n.nspname, c.relname
     order by min(dependents.depth) desc, c.relname
  loop
    for trig in
      select pg_get_triggerdef(t.oid, true) as def
        from pg_trigger t
       where t.tgrelid = rel.oid
         and not t.tgisinternal
       order by t.tgname
    loop
      trigger_sql := trigger_sql || trig.def;
    end loop;

    view_sql := view_sql || format(
      'create view %I.%I as %s',
      rel.nspname,
      rel.relname,
      rtrim(rel.def, E' \n\t;')
    );
    execute format('drop view %I.%I', rel.nspname, rel.relname);
  end loop;

  for col in
    select n.nspname, c.relname, a.attname
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      join pg_namespace tn on tn.oid = t.typnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and t.typname = 'stellar_address'
       and tn.nspname = 'public'
       and a.attnum > 0
       and not a.attisdropped
     order by c.relname, a.attnum
  loop
    execute format(
      'alter table %I.%I alter column %I type text',
      col.nspname, col.relname, col.attname
    );
  end loop;

  -- Drop walked dependents first. Recreate bases first.
  for i in reverse coalesce(array_length(view_sql, 1), 0) .. 1 loop
    execute view_sql[i];
  end loop;

  foreach stmt in array trigger_sql loop
    execute stmt;
  end loop;
end
$address_text$;

-- 2. Drop the domain once no column, view, or composite still uses it.
do $address_text$
begin
  if to_regtype('public.stellar_address') is null then
    return;
  end if;

  if exists (
    select 1
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_type t on t.oid = a.atttypid
      join pg_namespace tn on tn.oid = t.typnamespace
     where t.typname = 'stellar_address'
       and tn.nspname = 'public'
       and a.attnum > 0
       and not a.attisdropped
       and c.relkind in ('r', 'p', 'v', 'm', 'c', 'f')
  ) then
    return;
  end if;

  drop domain public.stellar_address;
end
$address_text$;

-- 3. network_id must accept testnet, mainnet, and devnet.
--
-- A check that already accepts devnet (the demo database) is left untouched,
-- including its name. Otherwise the existing check constraint is read from
-- pg_constraint, dropped, and replaced with the three-value check.
do $address_text$
declare
  con record;
  allows_devnet boolean;
begin
  if to_regtype('public.network_id') is null then
    return;
  end if;

  begin
    perform 'devnet'::public.network_id;
    allows_devnet := true;
  exception
    when check_violation then
      allows_devnet := false;
  end;

  if allows_devnet then
    return;
  end if;

  for con in
    select conname
      from pg_constraint
     where contypid = 'public.network_id'::regtype
       and contype = 'c'
  loop
    execute format(
      'alter domain public.network_id drop constraint %I',
      con.conname
    );
  end loop;

  alter domain public.network_id
    add check (value in ('testnet', 'mainnet', 'devnet'));
end
$address_text$;
