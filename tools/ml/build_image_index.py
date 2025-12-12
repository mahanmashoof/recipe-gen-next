"""
Build an image embedding index for recipe image retrieval.

Outputs under C:\projects\it\datasets\recipe-ml\models:
  - image_index.bin (float32, row-major, normalized embeddings)
  - image_index.shape.json (e.g., [N, 1280])
  - image_index_meta.csv (index,Title,Image_Name,Image_Path)
  - mobilenet input size: 224x224 RGB, normalized to [0,1]
"""
import os
import json
import csv
import numpy as np
import pandas as pd
from PIL import Image
from keras.applications import MobileNetV2
from keras.models import Model

DATASET_ROOT = r"C:\projects\it\datasets\recipe-ml"
IMG_DIR = os.path.join(DATASET_ROOT, "images")
CSV_PATH = os.path.join(DATASET_ROOT, "labels.csv")
MODEL_DIR = os.path.join(DATASET_ROOT, "models")
INDEX_BIN = os.path.join(MODEL_DIR, "image_index.bin")
INDEX_SHAPE = os.path.join(MODEL_DIR, "image_index.shape.json")
INDEX_META = os.path.join(MODEL_DIR, "image_index_meta.csv")

IMG_SIZE = (224, 224)
# To speed up initial build, cap processed images. Set to None for all.
MAX_IMAGES = None

def iter_images(csv_path, img_dir):
    import glob
    df = pd.read_csv(csv_path, index_col=0)
    df = df.dropna(subset=["Title", "Image_Name"]) 
    df = df[df["Image_Name"] != "#NAME?"]

    all_image_files = glob.glob(os.path.join(img_dir, "*.jpg"))
    lookup = {}
    for p in all_image_files:
        base = os.path.basename(p).replace(".jpg", "")
        if base.startswith("-"):
            base = base[1:]
        parts = base.split("-")
        while parts and parts[-1].isdigit():
            parts.pop()
        base = "-".join(parts)
        lookup[base] = p

    matched = 0
    for _, row in df.iterrows():
        name = str(row["Image_Name"]).strip()
        path = lookup.get(name)
        if not path or not os.path.exists(path):
            continue
        matched += 1
        yield row["Title"], name, path

    print(f"Matched {matched} images from CSV against directory")

def build_feature_model():
    base = MobileNetV2(weights='imagenet', include_top=False, input_shape=(224,224,3), pooling='avg')
    return base  # outputs 1280-d feature

def load_and_preprocess(path):
    img = Image.open(path).convert('RGB').resize(IMG_SIZE)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    return np.expand_dims(arr, axis=0)

def main():
    os.makedirs(MODEL_DIR, exist_ok=True)
    model = build_feature_model()

    embeddings = []
    meta_rows = []
    batch_imgs = []
    batch_meta = []
    batch_size = 64

    idx = 0
    for title, img_name, img_path in iter_images(CSV_PATH, IMG_DIR):
        x = load_and_preprocess(img_path)
        batch_imgs.append(x)
        batch_meta.append((idx, title, img_name, img_path))

        if len(batch_imgs) >= batch_size:
            X = np.concatenate(batch_imgs, axis=0)
            feats = model.predict(X, verbose=0)  # (B, 1280)
            # L2 normalize
            norms = np.linalg.norm(feats, axis=1, keepdims=True) + 1e-10
            feats = feats / norms
            embeddings.extend(feats.astype(np.float32))
            meta_rows.extend(batch_meta)
            idx += len(batch_imgs)
            if idx % 512 == 0:
                print(f"Processed {idx} images...")
            batch_imgs = []
            batch_meta = []
            if MAX_IMAGES is not None and idx >= MAX_IMAGES:
                break

    # flush remaining
    if batch_imgs:
        X = np.concatenate(batch_imgs, axis=0)
        feats = model.predict(X, verbose=0)
        norms = np.linalg.norm(feats, axis=1, keepdims=True) + 1e-10
        feats = feats / norms
        embeddings.extend(feats.astype(np.float32))
        meta_rows.extend(batch_meta)
        idx += len(batch_imgs)

    if not embeddings:
        print("No embeddings computed. Exiting.")
        return

    M = np.stack(embeddings, axis=0)  # (N, 1280)
    with open(INDEX_BIN, 'wb') as f:
        f.write(M.tobytes(order='C'))
    with open(INDEX_SHAPE, 'w', encoding='utf-8') as f:
        json.dump([int(M.shape[0]), int(M.shape[1])], f)
    with open(INDEX_META, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(["index","Title","Image_Name","Image_Path"])
        w.writerows(meta_rows)

    print("\n✓ Image index built")
    print(f"  Embeddings: {INDEX_BIN}")
    print(f"  Shape: {INDEX_SHAPE}")
    print(f"  Meta: {INDEX_META}")

if __name__ == "__main__":
    main()
