"""Select hosted media tests without changing the Mobile build selector."""
import os

from pr_component_scope import changed_paths, video_required as baseline_video_required


# Keep shared tooling, dependency locks and selectors in video scope.
VIDEO_UNRELATED_FILES = {
    b"project-memory/EXECUTION_POLICY.md",
    b".github/workflows/browser-e2e.yml",
    b".github/workflows/ci-mobile.yml",
    b".github/workflows/ci-mobile-native.yml",
    b"scripts/testing/install-hosted-chromium.sh",
    b"tests/browser-e2e-policy.test.mjs",
    b"tests/mobile-native-release-policy.test.mjs",
}


def video_required(paths):
    if not paths:
        return True
    remaining = [path for path in paths if path not in VIDEO_UNRELATED_FILES]
    return bool(remaining) and baseline_video_required(remaining)


if __name__ == "__main__":
    paths = changed_paths(os.environ["GITHUB_EVENT_NAME"], os.environ["BASE_SHA"], os.environ["GITHUB_SHA"])
    required = video_required(paths)
    with open(os.environ["GITHUB_OUTPUT"], "a") as output, open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        print(f"video={str(required).lower()}", file=output)
        print(f"video: {'selected' if required else 'out of scope (not executed)'}", file=summary)
