-- Rescue reviews were removed from the site
drop policy if exists "Anyone reads reviews" on public.rescue_reviews;
drop policy if exists "Members review rescues other than their own" on public.rescue_reviews;
drop policy if exists "Authors and admins delete reviews" on public.rescue_reviews;
