-- The team is one department, so members no longer choose one.
--
-- Every member is in DEPARTMENT (app/constants.py). Backfill the rows created
-- while the field was optional, then require it so a member can never be stored
-- without one. No default is set on the column: the application always supplies
-- the value from the single constant, so there is only one place to change it.

UPDATE members
   SET department = 'Cybersecurity'
 WHERE department IS DISTINCT FROM 'Cybersecurity';

ALTER TABLE members ALTER COLUMN department SET NOT NULL;
