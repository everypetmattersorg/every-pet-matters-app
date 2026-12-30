-- Street address for shelters with more than one site, and where the animal is housed inside it
alter table public.adoptable_pets
  add column if not exists rescue_address text,
  add column if not exists kennel text;

-- The MCACC sync used to put the kennel ("East Shelter, Wing B - 182") in rescue_city
update public.adoptable_pets set
  kennel = rescue_city,
  rescue_address = case when rescue_city ilike 'east shelter%' then '1920 S Lewis, Mesa, AZ 85210' else '2500 S 27th Ave, Phoenix, AZ 85009' end,
  rescue_city = case when rescue_city ilike 'east shelter%' then 'Mesa' else 'Phoenix' end
where source = 'MCACC Priority' and rescue_city ~* '^(east|west) shelter';
