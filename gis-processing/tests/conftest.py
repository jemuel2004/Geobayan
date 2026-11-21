import sys
from pathlib import Path

# Make `geobayan_etl` importable when running `pytest` from gis-processing/.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
