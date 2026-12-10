-- Keep the contact details given for each booking on the booking itself.
-- Customers are matched by email, but email is not verified, so a later booking
-- must never overwrite an existing customer's details.
alter table public.appointments
  add column contact_name text not null check (char_length(contact_name) between 2 and 100),
  add column contact_phone text not null check (char_length(contact_phone) between 6 and 20);