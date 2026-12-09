-- Calendar Year 2027 Holiday List (including Additional Holiday on 2027-01-14 with Compensatory Working Day on 2027-01-09)
-- Idempotent: skips dates that already exist in holidays.

INSERT INTO holidays (name, date, has_compensation, replacement_date)
SELECT v.name, v.date, v.has_compensation, v.replacement_date
FROM (
  SELECT 'Additional Holiday' AS name, '2027-01-14' AS date, 1 AS has_compensation, '2027-01-09' AS replacement_date
  UNION ALL SELECT 'Pongal', '2027-01-15', 1, NULL
  UNION ALL SELECT 'Thiruvalluvar Day', '2027-01-16', 1, NULL
  UNION ALL SELECT 'Uzhavar Thirunal', '2027-01-17', 1, NULL
  UNION ALL SELECT 'Republic Day', '2027-01-26', 1, NULL
  UNION ALL SELECT 'Ramzan', '2027-03-10', 1, NULL
  UNION ALL SELECT 'Tamil New Year', '2027-04-14', 1, NULL
  UNION ALL SELECT 'May Day', '2027-05-01', 1, NULL
  UNION ALL SELECT 'Independence Day', '2027-08-15', 1, NULL
  UNION ALL SELECT 'Vinayagar Chaturthi', '2027-09-04', 1, NULL
  UNION ALL SELECT 'Gandhi Jayanthi', '2027-10-02', 1, NULL
  UNION ALL SELECT 'Ayutha Pooja', '2027-10-08', 1, NULL
  UNION ALL SELECT 'Deepavali', '2027-10-28', 1, NULL
  UNION ALL SELECT 'Deepavali', '2027-10-29', 1, NULL
  UNION ALL SELECT 'Christmas', '2027-12-25', 1, NULL
) v
WHERE NOT EXISTS (
  SELECT 1 FROM holidays h WHERE DATE(h.date) = DATE(v.date)
);
