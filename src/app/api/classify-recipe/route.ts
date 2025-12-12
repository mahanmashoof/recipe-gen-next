import { NextRequest, NextResponse } from "next/server";
import * as ort from "onnxruntime-node";
import sharp from "sharp";
import fs from "fs/promises";
import path from "path";

// Paths to model and classes
const MODEL_PATH = "C:/projects/it/datasets/recipe-ml/models/recipe_cls.onnx";
const CLASSES_PATH = "C:/projects/it/datasets/recipe-ml/models/classes.csv";

// Cache the session and classes
let session: ort.InferenceSession | null = null;
let classes: string[] | null = null;

async function getSession() {
  if (!session) {
    console.log("Loading ONNX model...");
    session = await ort.InferenceSession.create(MODEL_PATH);
    console.log("Model loaded successfully");
  }
  return session;
}

async function getClasses() {
  if (!classes) {
    console.log("Loading class mapping...");
    const csv = await fs.readFile(CLASSES_PATH, "utf-8");
    classes = csv
      .split("\n")
      .slice(1)
      .map((line) => line.trim())
      .filter(Boolean);
    console.log(`Loaded ${classes.length} classes`);
  }
  return classes;
}

async function preprocessImage(buffer: Buffer): Promise<Float32Array> {
  // Resize to 224x224 and normalize to [0, 1]
  const { data, info } = await sharp(buffer)
    .resize(224, 224)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Convert to float32 and normalize
  const float32Data = new Float32Array(224 * 224 * 3);
  for (let i = 0; i < data.length; i++) {
    float32Data[i] = data[i] / 255.0;
  }

  return float32Data;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("image") as File;

    if (!file) {
      return NextResponse.json(
        { error: "No image file provided" },
        { status: 400 }
      );
    }

    // Validate file type
    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "File must be an image" },
        { status: 400 }
      );
    }

    // Convert to buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Preprocess image
    const inputData = await preprocessImage(buffer);

    // Create tensor [1, 224, 224, 3]
    const tensor = new ort.Tensor("float32", inputData, [1, 224, 224, 3]);

    // Run inference
    const sess = await getSession();
    const feeds = { [sess.inputNames[0]]: tensor };
    const results = await sess.run(feeds);

    // Get output probabilities
    const outputTensor = results[sess.outputNames[0]];
    const probabilities = Array.from(outputTensor.data as Float32Array);

    // Get top 5 predictions
    const classNames = await getClasses();
    const predictions = probabilities
      .map((prob, idx) => ({
        class: classNames[idx] || `Class ${idx}`,
        probability: prob,
        confidence: `${(prob * 100).toFixed(2)}%`,
      }))
      .sort((a, b) => b.probability - a.probability)
      .slice(0, 5);

    return NextResponse.json({
      success: true,
      predictions,
      topPrediction: predictions[0],
    });
  } catch (error) {
    console.error("Classification error:", error);
    return NextResponse.json(
      { error: "Failed to classify image", details: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const classNames = await getClasses();
    return NextResponse.json({
      modelLoaded: session !== null,
      classCount: classNames.length,
      classes: classNames,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Model not ready", details: (error as Error).message },
      { status: 500 }
    );
  }
}
