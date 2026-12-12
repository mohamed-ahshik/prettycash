alter table public.transactions
  add column if not exists capture_id text;

create unique index if not exists transactions_user_capture_key
  on public.transactions (user_id, capture_id)
  where capture_id is not null;

create or replace function public.confirm_receipt_transaction(
  p_capture_id text,
  p_name text,
  p_date date,
  p_time text,
  p_category_id uuid,
  p_type text,
  p_amount numeric,
  p_icon text,
  p_note text,
  p_receipt_path text,
  p_receipt_data jsonb,
  p_items jsonb
) returns uuid
language plpgsql
security invoker
as $$
declare
  v_id uuid;
begin
  insert into public.transactions (
    capture_id, name, date, time, category_id, type, amount, icon, note,
    receipt_path, receipt_data
  ) values (
    p_capture_id, p_name, p_date, p_time, p_category_id, p_type, p_amount,
    p_icon, p_note, p_receipt_path, p_receipt_data
  )
  on conflict (user_id, capture_id) where capture_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.transactions
    where user_id = auth.uid() and capture_id = p_capture_id;
    return v_id;
  end if;

  insert into public.transaction_items (transaction_id, name, quantity, price, position)
  select v_id, x.name, x.quantity, x.price, x.position
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb))
    as x(name text, quantity numeric, price numeric, position integer);

  return v_id;
end;
$$;
