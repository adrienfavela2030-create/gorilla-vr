#!/usr/bin/env python3
"""Fail if a Quest APK is missing the store manifest pieces we can see offline."""

import os
import shutil
import subprocess
import sys
from pathlib import Path


def sdk_aapt() -> str:
    root = os.environ.get("ANDROID_SDK_ROOT") or os.environ.get("ANDROID_HOME") or ""
    tools = Path(root) / "build-tools"
    found = sorted(tools.glob("*/aapt")) if tools.is_dir() else []
    if not found:
        found = [Path(p) for p in [shutil.which("aapt") or ""] if p]
    if not found:
        raise SystemExit("aapt not found")
    return str(found[-1])


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("usage: check_apk.py <apk> [--release]")
    apk = sys.argv[1]
    release = "--release" in sys.argv
    code = os.environ.get("VERSION_CODE", "")
    aapt = sdk_aapt()
    badge = subprocess.check_output([aapt, "dump", "badging", apk], text=True, errors="replace")
    xml = subprocess.check_output([aapt, "dump", "xmltree", apk, "AndroidManifest.xml"], text=True, errors="replace")
    problems = []
    if "name='com.shush.vr'" not in badge:
        problems.append("package is not com.shush.vr")
    if code and f"versionCode='{code}'" not in badge:
        problems.append(f"versionCode is not {code}")
    if "sdkVersion:'29'" not in badge and "minSdkVersion:'29'" not in badge:
        # badging prints sdkVersion for min and targetSdkVersion for target
        if not any(line.startswith("sdkVersion:'") and "29" in line for line in badge.splitlines()):
            problems.append("minSdk is not 29")
    if "targetSdkVersion:'34'" not in badge:
        problems.append("targetSdk is not 34")
    native = [line for line in badge.splitlines() if "native-code" in line]
    joined = " ".join(native)
    if "arm64-v8a" not in joined:
        problems.append("arm64-v8a is missing")
    if "armeabi" in joined or "x86" in joined:
        problems.append(f"unexpected abi: {joined}")
    for needle in ("com.oculus.supportedDevices", "quest2", "quest3", "android.hardware.vr.headtracking"):
        if needle not in xml:
            problems.append(f"manifest missing {needle}")
    if "com.oculus.intent.category.VR" not in xml and "org.khronos.openxr.intent.category.IMMERSIVE_HMD" not in xml:
        problems.append("manifest missing the immersive VR category")
    # aapt prints required=true as 0xffffffff
    head = xml.split("android.hardware.vr.headtracking", 1)[-1][:800]
    if "0xffffffff" not in head and "true" not in head.split("required", 1)[-1][:80]:
        problems.append("head tracking is not required=true")
    if release and "application-debuggable" in badge:
        problems.append("release APK is debuggable")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        raise SystemExit(1)
    print("APK matches the Quest store manifest checks.")


if __name__ == "__main__":
    main()
