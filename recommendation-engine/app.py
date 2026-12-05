from pathlib import Path
import os

from flask import Flask, jsonify, request
from flask_cors import CORS

from engine import RecommendationEngine

ROOT = Path(__file__).resolve().parent.parent
DATASET = Path(os.getenv("DATASET_PATH", ROOT / "products.xlsx"))
engine = RecommendationEngine(DATASET)
app = Flask(__name__)
CORS(app)


@app.get("/health")
def health():
    return jsonify({"status": "ok", "products": len(engine.products)})


@app.get("/recommend/<product_id>")
def recommend(product_id):
    try:
        limit = int(request.args.get("limit", 5))
        if limit < 1:
            return jsonify({"error": "limit must be at least 1"}), 400
    except ValueError:
        return jsonify({"error": "limit must be an integer"}), 400
    result = engine.recommend(product_id, limit)
    if result is None:
        return jsonify({"error": "Product not found", "product_id": product_id}), 404
    return jsonify(result)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_DEBUG") == "1")
