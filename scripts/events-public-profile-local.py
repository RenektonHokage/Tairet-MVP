"""Start, inspect or stop only the loopback Events public profile review."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests/events-public-profile"))
from profile_launcher import main

if __name__ == "__main__":
    raise SystemExit(main())
