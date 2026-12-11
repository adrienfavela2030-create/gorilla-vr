#!/usr/bin/env python3
"""Patch the Quest export preset and meta.cfg for one CI export. Does not print secrets."""

import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def set_line(text: str, key: str, value: str) -> str:
    pattern = re.compile(rf"^{re.escape(key)}=.*$", re.M)
    if not pattern.search(text):
        raise SystemExit(f"export_presets.cfg has no {key}")
    return pattern.sub(f"{key}={value}", text, count=1)


def main() -> None:
    code = os.environ.get("VERSION_CODE", "").strip()
    if not code.isdigit():
        raise SystemExit("VERSION_CODE must be an integer")
    preset_path = ROOT / "export_presets.cfg"
    text = preset_path.read_text()
    text = set_line(text, "version/code", code)
    text = set_line(text, "version/name", f'"0.1.{code}"')
    text = set_line(text, "package/unique_name", '"com.shush.vr"')
    text = set_line(text, "gradle_build/min_sdk", '"29"')
    text = set_line(text, "gradle_build/target_sdk", '"34"')
    if "--release" in sys.argv:
        alias = os.environ.get("ANDROID_KEY_ALIAS", "shush") or "shush"
        password = os.environ.get("ANDROID_KEYSTORE_PASSWORD", "")
        if not password:
            raise SystemExit("Release export needs ANDROID_KEYSTORE_PASSWORD.")
        text = set_line(text, "keystore/release", '"res://release.keystore"')
        text = set_line(text, "keystore/release_user", f'"{alias}"')
        text = set_line(text, "keystore/release_password", f'"{password}"')
    preset_path.write_text(text)
    app_id = os.environ.get("META_APP_ID", "").strip()
    api = os.environ.get("SHUSH_API_URL", "").strip().rstrip("/")
    if app_id and not app_id.isdigit():
        raise SystemExit("META_APP_ID should be the numeric id from the Meta dashboard.")
    if any(ch in api for ch in "\"\n\r"):
        raise SystemExit("SHUSH_API_URL has an unsupported character.")
    if app_id or api:
        cfg = ROOT / "config" / "meta.cfg"
        body = cfg.read_text()
        if app_id:
            body = re.sub(r'^app_id=.*$', f'app_id="{app_id}"', body, count=1, flags=re.M)
        if api:
            body = re.sub(r'^api_url=.*$', f'api_url="{api}"', body, count=1, flags=re.M)
        cfg.write_text(body)
        print("Wrote the Meta App ID into this build's config.")
    print(f"Export versionCode {code} package com.shush.vr")


if __name__ == "__main__":
    main()
