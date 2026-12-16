-- Separate the page title from the place name used in texts/emails
-- ("Reminder: dog walking at <place_name> tomorrow").
alter table walk_programs add column if not exists place_name text;

update walk_programs
set name = 'Friends of Snowflake Dog Walk Sign up',
    place_name = coalesce(place_name, 'ACO at Snowflake'),
    updated_date = now()
where slug = 'snowflake-aco';
