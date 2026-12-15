"""Carry just the collector setting across launch boundaries without mise."""
from pathlib import Path
import tomllib

CONFIG = Path(__file__).resolve().parents[3] / ".mise/config.toml"
KEY = "BUN_JSC_useStochasticMutatorScheduler"
OPTIONS = {KEY: tomllib.loads(CONFIG.read_text())["env"][KEY]}
