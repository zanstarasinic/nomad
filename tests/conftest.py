import pytest

from core import config


@pytest.fixture(autouse=True)
def isolated_runtime(tmp_path, monkeypatch):
    """Tests never touch the real data folder, never start the daily job and never send notifications."""
    data = tmp_path / "data"
    monkeypatch.setattr(config, "DATA_DIR", data)
    monkeypatch.setattr(config, "DB_PATH", data / "finance.db")
    monkeypatch.setattr(config, "BACKUP_DIR", data / "backups")
    monkeypatch.setattr(config, "LEGACY_DB", tmp_path / "legacy-finance.db")
    monkeypatch.setattr(config, "LEGACY_KEY", tmp_path / "legacy-private.pem")
    monkeypatch.setattr(config, "AUTO_SYNC_ENABLED", False)
    monkeypatch.setattr(config, "NTFY_URL", "")
