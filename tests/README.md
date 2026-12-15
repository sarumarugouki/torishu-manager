# Verification

Run node --test core.test.mjs tests/cloud.test.mjs from the repository root using Node.js 24. Current result: 23 passed. Cloud HTTP requests are mocked and SQL tests here are static checks, not proof of live RLS behavior. db/rls-tests.sql is an unexecuted integration suite for a disposable isolated test database.
