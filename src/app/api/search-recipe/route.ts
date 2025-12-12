import { NextRequest, NextResponse } from "next/server";
import * as ort from "onnxruntime-node";
import sharp from "sharp";
import fs from "fs";
import path from "path";

const MODEL_DIR = "C:/projects/it/datasets/recipe-ml/models";
const ONNX_MODEL = path.join(MODEL_DIR, "mobilenetv2_feat.onnx");
const INDEX_BIN = path.join(MODEL_DIR, "image_index.bin");
const INDEX_SHAPE = path.join(MODEL_DIR, "image_index.shape.json");
const INDEX_META = path.join(MODEL_DIR, "image_index_meta.csv");

let sessionPromise: Promise<ort.InferenceSession> | null = null;
let indexMatrix: Float32Array | null = null; // flattened row-major
let indexRows = 0;
let indexCols = 0;
let meta: Array<{
  index: number;
  Title: string;
  Image_Name: string;
  Image_Path: string;
}> = [];

async function ensureLoaded() {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(ONNX_MODEL, {
      executionProviders: ["cpu"],
    });
  }
  if (!indexMatrix) {
    const shape = JSON.parse(fs.readFileSync(INDEX_SHAPE, "utf-8")) as [
      number,
      number
    ];
    indexRows = shape[0];
    indexCols = shape[1];
    const buf = fs.readFileSync(INDEX_BIN);
    indexMatrix = new Float32Array(
      buf.buffer,
      buf.byteOffset,
      buf.byteLength / 4
    );
    const lines = fs
      .readFileSync(INDEX_META, "utf-8")
      .split(/\r?\n/)
      .filter(Boolean);
    // header: index,Title,Image_Name,Image_Path
    meta = lines.slice(1).map((line) => {
      const [i, t, n, p] = parseCsvLine(line);
      return { index: Number(i), Title: t, Image_Name: n, Image_Path: p };
    });
  }
  return sessionPromise;
}

function parseCsvLine(line: string): [string, string, string, string] {
  // naive CSV parse for simple fields; handles quoted commas
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  while (out.length < 4) out.push("");
  return [out[0], out[1], out[2], out[3]];
}

async function preprocessImageToTensor(file: Buffer) {
  const width = 224;
  const height = 224;
  // Keep sRGB, drop alpha, then get raw RGB bytes
  const img = await sharp(file)
    .resize(width, height)
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  const floatData = new Float32Array(width * height * 3);
  for (let i = 0; i < img.length; i++) {
    floatData[i] = img[i] / 255.0;
  }
  const input = new ort.Tensor("float32", floatData, [1, height, width, 3]);
  return input;
}

function l2norm(vec: Float32Array) {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  const inv = 1 / (Math.sqrt(sum) + 1e-10);
  for (let i = 0; i < vec.length; i++) vec[i] *= inv;
}

function topKSimilar(query: Float32Array, k: number) {
  // indexMatrix: flattened [rows, cols]
  const scores: Array<{ idx: number; score: number }> = [];
  for (let r = 0; r < indexRows; r++) {
    let dot = 0;
    const base = r * indexCols;
    for (let c = 0; c < indexCols; c++) {
      dot += query[c] * (indexMatrix as Float32Array)[base + c];
    }
    if (scores.length < k) {
      scores.push({ idx: r, score: dot });
      if (scores.length === k) scores.sort((a, b) => b.score - a.score);
    } else if (dot > scores[k - 1].score) {
      scores[k - 1] = { idx: r, score: dot };
      scores.sort((a, b) => b.score - a.score);
    }
  }
  return scores;
}

export async function GET() {
  try {
    await ensureLoaded();
    return NextResponse.json({
      status: "ready",
      rows: indexRows,
      dims: indexCols,
      model: path.basename(ONNX_MODEL),
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || String(e) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await ensureLoaded();
    const form = await req.formData();
    const file = form.get("image") as File | null;
    if (!file) return NextResponse.json({ error: "No image" }, { status: 400 });
    const buf = Buffer.from(await file.arrayBuffer());
    const input = await preprocessImageToTensor(buf);
    const outputs = await (await session).run({ input });
    const emb = outputs[Object.keys(outputs)[0]] as ort.Tensor;
    const q = new Float32Array((emb.data as Float32Array).slice(0));
    l2norm(q);
    const top = topKSimilar(q, 5);
    const results = top.map(({ idx, score }) => ({
      score,
      meta: meta[idx] || null,
    }));
    return NextResponse.json({ results });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || String(e) },
      { status: 500 }
    );
  }
}
