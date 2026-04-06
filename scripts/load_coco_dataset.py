#!/usr/bin/env python3
"""
Load COCO 2017 dataset from Kaggle via kagglehub and save it locally.

Usage:
  pip install kagglehub[pandas-datasets]
  python scripts/load_coco_dataset.py

Set FILE_PATH below to the dataset file you want (e.g. a CSV path inside the dataset).
"""

import os
import sys

# Install check
try:
    import kagglehub
    from kagglehub import KaggleDatasetAdapter
except ImportError:
    print("Missing dependency. Run: pip install kagglehub[pandas-datasets]")
    sys.exit(1)

# --- Config: set the path to the file you want to load from the dataset ---
FILE_PATH = ""  # e.g. "train.csv" or "annotations/some_file.csv" - leave "" to list available files
DATASET_OWNER_SLUG = "awsaf49/coco-2017-dataset"
OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "coco-2017")
os.makedirs(OUTPUT_DIR, exist_ok=True)


def main():
    print("Loading dataset (this may download on first run)...")
    if not FILE_PATH:
        # List dataset and download root so user can see structure
        path = kagglehub.dataset_download(DATASET_OWNER_SLUG)
        print("Dataset downloaded to:", path)
        for root, _dirs, files in os.walk(path):
            for f in files[:20]:  # limit output
                print("  ", os.path.join(root, f).replace(path, ""))
        print("Set FILE_PATH in this script to a file path above, then run again to load and save it.")
        return

    df = kagglehub.load_dataset(
        KaggleDatasetAdapter.PANDAS,
        DATASET_OWNER_SLUG,
        FILE_PATH,
    )
    print("First 5 records:", df.head())

    # Save to project data folder
    out_path = os.path.join(OUTPUT_DIR, os.path.basename(FILE_PATH) or "data.csv")
    df.to_csv(out_path, index=False)
    print("Saved to:", os.path.abspath(out_path))


if __name__ == "__main__":
    main()
