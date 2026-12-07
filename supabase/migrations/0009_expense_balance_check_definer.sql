-- =============================================================================
-- 0009 — expense balance check runs as its owner
--
-- Found by the hosted Phase 7 check (8 Dec 2026): every create_expense call
-- failed with "permission denied for function expense_assert_balanced".
--
-- Why: the allocation-sum constraint triggers (0008) are DEFERRED, so they fire
-- at COMMIT — after create_expense / update_expense / delete_expense have
-- returned and their SECURITY DEFINER scope has ended. At that moment the
-- current role is the API caller (`authenticated`), which (correctly) has no
-- EXECUTE on the internal helper. verify_security.sql did not catch it because
-- it rolls back, so deferred triggers never fire; PGlite did not reproduce it.
--
-- Fix: run the trigger functions and the helper as their owner, so the check
-- never depends on the caller's privileges or on RLS hiding rows from it.
-- Trigger functions cannot be called directly, and the helper stays revoked
-- from every client role, so nothing new is exposed. Forward-only, idempotent.
-- =============================================================================

alter function public.expense_assert_balanced(uuid)       security definer;
alter function public.expenses_check_balanced()           security definer;
alter function public.expense_allocations_check_balanced() security definer;

-- Unchanged, restated for clarity: clients may not call any of them.
revoke all on function public.expense_assert_balanced(uuid)        from public, anon, authenticated;
revoke all on function public.expenses_check_balanced()            from public, anon, authenticated;
revoke all on function public.expense_allocations_check_balanced() from public, anon, authenticated;
