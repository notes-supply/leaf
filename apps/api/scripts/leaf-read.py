"""Read the same head and checks that ./leaf ship will use."""
import os
import sys
from pathlib import Path

os.execv(sys.executable, [sys.executable, str(Path(__file__).with_name("leaf-ship.py")), "--read", *sys.argv[1:]])
