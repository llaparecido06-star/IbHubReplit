-- Delete wines (and their reviews) from EU countries listed for reimport.
-- Run STEP 1 first, then STEP 2.
-- Safe to run multiple times (no rows = no error).

-- STEP 1: delete all reviews for wines from these countries
DELETE FROM wine_reviews
WHERE wine_id IN (
  SELECT id FROM wines
  WHERE pais IN (
    'Austria',
    'Belgium',
    'Bulgaria',
    'Croatia',
    'Cyprus',
    'Czech Republic',
    'Denmark',
    'Estonia',
    'Finland',
    'Fr Germany',
    'France',
    'Greece',
    'Hungary',
    'Ireland',
    'Italy',
    'Latvia',
    'Lithuania',
    'Luxembourg',
    'Malta',
    'Netherlands',
    'Poland',
    'Portugal',
    'Romania',
    'Slovakia',
    'Slovenia',
    'Spain',
    'Sweden'
  )
);

-- STEP 2: delete the wines themselves
DELETE FROM wines
WHERE pais IN (
  'Austria',
  'Belgium',
  'Bulgaria',
  'Croatia',
  'Cyprus',
  'Czech Republic',
  'Denmark',
  'Estonia',
  'Finland',
  'Fr Germany',
  'France',
  'Greece',
  'Hungary',
  'Ireland',
  'Italy',
  'Latvia',
  'Lithuania',
  'Luxembourg',
  'Malta',
  'Netherlands',
  'Poland',
  'Portugal',
  'Romania',
  'Slovakia',
  'Slovenia',
  'Spain',
  'Sweden'
);

-- Verify: should return 0 rows after cleanup
-- SELECT pais, count(*) FROM wines
-- WHERE pais IN ('Austria','France','Italy','Spain','Portugal','Germany')
-- GROUP BY pais;
