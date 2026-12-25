process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:5432/fleetcore_test?schema=public';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ||
  'e2e_test_jwt_secret_key_with_at_least_32_characters';
process.env.SETTINGS_ENCRYPTION_KEY =
  process.env.SETTINGS_ENCRYPTION_KEY ||
  'e2e_test_settings_encryption_key_min_32_chars';
