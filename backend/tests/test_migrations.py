"""Migrations apply, roll back, and match the models exactly."""

from tests.conftest import run_alembic

HEAD = "0001"


def test_migrations_round_trip_and_match_models():
    assert run_alembic("downgrade", "base").returncode == 0
    up = run_alembic("upgrade", "head")
    assert up.returncode == 0, up.stderr
    current = run_alembic("current")
    assert HEAD in current.stdout
    check = run_alembic("check")
    assert check.returncode == 0, check.stdout + check.stderr
