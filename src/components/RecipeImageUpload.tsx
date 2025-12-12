"use client";

import { useState } from "react";
import Loading from "./Loading";

interface Prediction {
  class: string;
  probability: number;
  confidence: string;
}

interface ClassificationResult {
  success: boolean;
  predictions: Prediction[];
  topPrediction: Prediction;
}

export function RecipeImageUpload() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ClassificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setResult(null);
    setError(null);

    // Create preview
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleClassify = async () => {
    if (!selectedFile) return;

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("image", selectedFile);

      const response = await fetch("/api/classify-recipe", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Classification failed");
      }

      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto p-6 space-y-6">
      <div className="bg-white rounded-lg shadow-md p-6">
        <h2 className="text-2xl font-serif font-bold text-amber-800 mb-4">
          Recipe Image Classifier
        </h2>

        {/* File Input */}
        <div className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Upload a food/recipe image
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="mt-1 block w-full text-sm text-gray-500
                file:mr-4 file:py-2 file:px-4
                file:rounded-full file:border-0
                file:text-sm file:font-semibold
                file:bg-amber-50 file:text-amber-700
                hover:file:bg-amber-100
                cursor-pointer"
            />
          </label>

          {/* Preview */}
          {preview && (
            <div className="relative w-full h-64 bg-gray-100 rounded-lg overflow-hidden">
              <img
                src={preview}
                alt="Preview"
                className="w-full h-full object-contain"
              />
            </div>
          )}

          {/* Classify Button */}
          {selectedFile && !loading && (
            <button
              onClick={handleClassify}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors"
            >
              Classify Recipe
            </button>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex justify-center py-8">
              <Loading />
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
              <p className="font-semibold">Error</p>
              <p className="text-sm">{error}</p>
            </div>
          )}

          {/* Results */}
          {result && (
            <div className="space-y-4">
              {/* Top Prediction */}
              <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4">
                <h3 className="text-lg font-semibold text-amber-900 mb-2">
                  Top Prediction
                </h3>
                <div className="flex justify-between items-center">
                  <span className="text-xl font-serif text-amber-800">
                    {result.topPrediction.class}
                  </span>
                  <span className="text-2xl font-bold text-amber-600">
                    {result.topPrediction.confidence}
                  </span>
                </div>
              </div>

              {/* All Predictions */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">
                  All Predictions
                </h3>
                <div className="space-y-2">
                  {result.predictions.map((pred, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between items-center text-sm"
                    >
                      <span className="text-gray-700">{pred.class}</span>
                      <div className="flex items-center gap-2">
                        <div className="w-32 bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-amber-500 h-2 rounded-full"
                            style={{ width: `${pred.probability * 100}%` }}
                          />
                        </div>
                        <span className="text-gray-600 w-12 text-right">
                          {pred.confidence}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
