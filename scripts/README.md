# Scripts – how to run

## Load COCO 2017 dataset (`load_coco_dataset.py`)

This script downloads the Kaggle COCO 2017 dataset and saves a chosen file into `data/coco-2017/`.

### 1. Install dependencies

From the **project root** (Wellness Ai):

```bash
pip install -r scripts/requirements.txt
```

Or only kagglehub with pandas:

```bash
pip install "kagglehub[pandas-datasets]"
```

### 2. (Optional) Kaggle login

If the dataset requires it or you hit rate limits:

- Create a Kaggle account and add an API token: https://www.kaggle.com/settings → “Create New Token”.
- Put `kaggle.json` in `~/.kaggle/` (or set `KAGGLE_USERNAME` / `KAGGLE_KEY`).

### 3. Run the script

From the **project root**:

```bash
python scripts/load_coco_dataset.py
```

- **First run with `FILE_PATH` left empty:** the script downloads the dataset and prints the file paths it contains. No CSV is saved yet.
- **Then:** open `scripts/load_coco_dataset.py`, set `FILE_PATH` to one of the paths shown (e.g. `"train.csv"` or the path to a CSV inside the dataset), save, and run again:

```bash
python scripts/load_coco_dataset.py
```

You should see “Loading dataset…”, “First 5 records:”, and “Saved to: …”. The file will be in `data/coco-2017/`.

### One-liner from project root

```bash
pip install -r scripts/requirements.txt && python scripts/load_coco_dataset.py
```
