"""
Export a MobileNetV2 feature extractor (GAP output) to ONNX for Node inference.

Writes: C:\projects\it\datasets\recipe-ml\models\mobilenetv2_feat.onnx
"""
import os
import numpy as np
import tensorflow as tf
from keras.applications import MobileNetV2
import tf2onnx

DATASET_ROOT = r"C:\projects\it\datasets\recipe-ml"
MODEL_DIR = os.path.join(DATASET_ROOT, "models")
ONNX_PATH = os.path.join(MODEL_DIR, "mobilenetv2_feat.onnx")

def main():
    os.makedirs(MODEL_DIR, exist_ok=True)
    model = MobileNetV2(weights='imagenet', include_top=False, input_shape=(224,224,3), pooling='avg')

    spec = (tf.TensorSpec((1,224,224,3), tf.float32, name="input"),)
    model.output_names = ["embeddings"]
    model.get_layer(index=-1)._name = "embeddings"
    onnx_model, _ = tf2onnx.convert.from_keras(
        model,
        input_signature=spec,
        opset=13,
        output_path=ONNX_PATH,
    )
    print(f"\n✓ Exported feature extractor to {ONNX_PATH}")

if __name__ == "__main__":
    main()
