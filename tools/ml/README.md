# Recipe Image Retrieval (Embedding Index)

This setup builds an image embedding index and serves a local API to find similar recipes from a photo. It’s a better fit than per‑recipe classification when you have one image per recipe.

## 1) Dataset

Place your data at `C:\projects\it\datasets\recipe-ml`:

```
C:\projects\it\datasets\recipe-ml\
├── images/           # All recipe images (.jpg)
└── labels.csv        # Title, Ingredients, Instructions, Image_Name, Cleaned_Ingredients
```

## 2) Build the index

```powershell
& "C:\projects\it\python-envs\slm\Scripts\Activate.ps1"
& "C:\projects\it\python-envs\slm\Scripts\python.exe" tools\ml\build_image_index.py
```

Outputs under `C:\projects\it\datasets\recipe-ml\models`:

- `image_index.bin` (float32 embeddings)
- `image_index.shape.json`
- `image_index_meta.csv`

Tip: The script caps to 2k images for speed. Set `MAX_IMAGES = None` in the file to index everything.

## 3) Export feature extractor (ONNX)

```powershell
& "C:\projects\it\python-envs\slm\Scripts\python.exe" tools\ml\export_feature_extractor_onnx.py
```

Creates: `mobilenetv2_feat.onnx` in the same `models` folder.

## 4) Run the API

```powershell
npm run dev
```

Check readiness: http://localhost:3000/api/search-recipe

Search via POST:

```powershell
curl.exe -X POST -F "image=@C:\path\to\test.jpg" http://localhost:3000/api/search-recipe
```

## 5) Next: Macro estimation (optional)

You can estimate macros by taking the top similar recipes and aggregating per‑ingredient macros from `Cleaned_Ingredients`. Add a new API route (e.g., `/api/estimate-macros`) that:

- Reuses the embedding output from `/api/search-recipe`
- Looks up ingredients for the top matches from `labels.csv`
- Sums approximate macros from a small dictionary (rice/chicken/etc.)

This keeps everything local and fast, and works even with sparse data.

## Files

- `tools/ml/build_image_index.py` – build embeddings index
- `tools/ml/export_feature_extractor_onnx.py` – export ONNX feature model
- `src/app/api/search-recipe/route.ts` – image similarity API
- `tools/ml/requirements.txt` – Python deps

Deprecated:

- `tools/ml/train.py`, `tools/ml/export_onnx.py`, `/api/classify-recipe`, `RecipeImageUpload.tsx` (classification UI)
