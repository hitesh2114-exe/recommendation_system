"""Transparent, content-based hybrid recommendations built from products.xlsx."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

DEFAULT_WEIGHTS = {
    "description_similarity": 0.50,
    "category_similarity": 0.20,
    "rating_score": 0.10,
    "price_similarity": 0.10,
    "popularity_score": 0.10,
}
TEXT_COLUMNS = ("name", "description", "brand", "tags", "product_type", "sub_category")


def _text(value: Any) -> str:
    return "" if pd.isna(value) else str(value).strip()


def _number(value: Any) -> float | None:
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def _clean(value: Any) -> Any:
    """Convert pandas/numpy values into JSON-safe Python values."""
    if value is None or pd.isna(value):
        return None
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, np.generic):
        return value.item()
    return value


class RecommendationEngine:
    def __init__(
        self, dataset_path: str | Path, weights: dict[str, float] | None = None
    ):
        self.dataset_path = Path(dataset_path)
        self.weights = {**DEFAULT_WEIGHTS, **(weights or {})}
        if any(v < 0 for v in self.weights.values()) or sum(self.weights.values()) <= 0:
            raise ValueError("Weights must be non-negative and have a positive total")
        total = sum(self.weights.values())
        self.weights = {key: value / total for key, value in self.weights.items()}
        self.products = pd.read_excel(self.dataset_path).replace({np.nan: None})
        self.products.columns = [str(c).strip().lower() for c in self.products.columns]
        if "product_id" not in self.products or "name" not in self.products:
            raise ValueError("Dataset must contain product_id and name columns")
        self.products["product_id"] = self.products["product_id"].map(_text)
        self.products = self.products.drop_duplicates(
            "product_id", keep="first"
        ).reset_index(drop=True)
        for col in TEXT_COLUMNS:
            if col not in self.products:
                self.products[col] = ""
            self.products[col] = self.products[col].map(_text)
        self._id_to_index = {pid: i for i, pid in enumerate(self.products.product_id)}
        corpus = self.products.apply(
            lambda row: " ".join(row[c] for c in TEXT_COLUMNS), axis=1
        )
        self._tfidf = TfidfVectorizer(
            stop_words="english", ngram_range=(1, 2), min_df=1, max_features=15000
        ).fit_transform(corpus)
        self._rating_max = self._column_max("rating", fallback=5.0)
        self._review_max = max(1.0, self._column_max("review_count", fallback=1.0))

    def _column_max(self, col: str, fallback: float) -> float:
        if col not in self.products:
            return fallback
        vals = [_number(v) for v in self.products[col]]
        return max((v for v in vals if v is not None), default=fallback) or fallback

    def _value(self, row: pd.Series, col: str) -> Any:
        return row[col] if col in row.index else None

    def _available(self, row: pd.Series) -> bool:
        stock = _number(self._value(row, "stock"))
        return stock is None or stock > 0

    def _rating_score(self, row: pd.Series) -> float:
        rating = _number(self._value(row, "rating"))
        if rating is None:
            return 0.5
        scale = 5.0 if self._rating_max <= 5 else self._rating_max
        return float(np.clip(rating / scale, 0, 1))

    def _popularity(self, row: pd.Series) -> float:
        reviews = max(0.0, _number(self._value(row, "review_count")) or 0.0)
        review_score = math.log1p(reviews) / math.log1p(self._review_max)
        bestseller = self._value(row, "is_bestseller")
        is_best = str(bestseller).strip().lower() in {"1", "true", "yes", "y"}
        return float(np.clip(0.8 * review_score + 0.2 * is_best, 0, 1))

    @staticmethod
    def _category(source: pd.Series, candidate: pd.Series) -> float:
        source_cat, candidate_cat = (
            _text(source.get("category")),
            _text(candidate.get("category")),
        )
        source_sub, candidate_sub = (
            _text(source.get("sub_category")),
            _text(candidate.get("sub_category")),
        )
        if (
            source_cat
            and candidate_cat
            and source_cat.casefold() == candidate_cat.casefold()
        ):
            return (
                1.0
                if source_sub
                and candidate_sub
                and source_sub.casefold() == candidate_sub.casefold()
                else 0.8
            )
        if (
            source_sub
            and candidate_sub
            and source_sub.casefold() == candidate_sub.casefold()
        ):
            return 0.5
        return 0.0

    @staticmethod
    def _price(source: pd.Series, candidate: pd.Series) -> float:
        a, b = _number(source.get("price")), _number(candidate.get("price"))
        if a is None or b is None or a < 0 or b < 0:
            return 0.5
        return float(math.exp(-abs(math.log1p(a) - math.log1p(b))))

    def recommend(self, product_id: str, limit: int = 5) -> dict[str, Any] | None:
        product_id = str(product_id).strip()
        if product_id not in self._id_to_index:
            return None
        source_idx = self._id_to_index[product_id]
        source = self.products.iloc[source_idx]
        similarities = cosine_similarity(self._tfidf[source_idx], self._tfidf).ravel()
        results = []
        for idx, candidate in self.products.iterrows():
            if idx == source_idx or not self._available(candidate):
                continue
            description = float(np.clip(similarities[idx], 0, 1))
            category = self._category(source, candidate)
            rating = self._rating_score(candidate)
            price = self._price(source, candidate)
            popularity = self._popularity(candidate)
            components = {
                "description_similarity": description,
                "category_similarity": category,
                "rating_score": rating,
                "price_similarity": price,
                "popularity_score": popularity,
            }
            score = sum(self.weights[key] * value for key, value in components.items())
            item = {k: _clean(v) for k, v in candidate.to_dict().items()}
            item.update(components)
            item["hybrid_score"] = float(score)
            results.append(item)
        results.sort(key=lambda item: item["hybrid_score"], reverse=True)
        return {
            "product": {k: _clean(v) for k, v in source.to_dict().items()},
            "product_id": product_id,
            "weights": self.weights,
            "recommendations": results[: max(1, min(int(limit), 50))],
        }
