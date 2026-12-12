const express = require("express");
const cors = require("cors");
const path = require("path");
const xlsx = require("xlsx");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());
const port = Number(process.env.PORT || 4000);
const datasetPath = path.resolve(
  __dirname,
  "..",
  process.env.DATASET_PATH || "../products.xlsx"
);

function loadProducts() {
  const workbook = xlsx.readFile(datasetPath, { cellDates: true });
  const rows = xlsx.utils.sheet_to_json(
    workbook.Sheets[workbook.SheetNames[0]],
    { defval: null }
  );
  return rows.map((row) => ({
    ...row,
    product_id: String(row.product_id ?? "").trim(),
    price: numberOrNull(row.price),
    mrp: numberOrNull(row.mrp),
    discount_percent: numberOrNull(row.discount_percent),
    rating: numberOrNull(row.rating),
    review_count: numberOrNull(row.review_count),
    stock: numberOrNull(row.stock),
    is_bestseller: Boolean(Number(row.is_bestseller)),
  }));
}
function numberOrNull(value) {
  const n = Number(value);
  return value == null || value === "" || !Number.isFinite(n) ? null : n;
}
let products;
try {
  products = loadProducts();
  console.log(`Loaded ${products.length} products from ${datasetPath}`);
} catch (error) {
  console.error(`Could not load workbook at ${datasetPath}: ${error.message}`);
  process.exit(1);
}

app.get("/health", (_req, res) =>
  res.json({ status: "ok", products: products.length })
);
app.get("/api/categories", (_req, res) =>
  res.json([...new Set(products.map((p) => p.category).filter(Boolean))].sort())
);
app.get("/api/brands", (_req, res) =>
  res.json([...new Set(products.map((p) => p.brand).filter(Boolean))].sort())
);
app.get("/api/products", (req, res) => {
  const q = String(req.query.search || "")
    .trim()
    .toLowerCase();
  const category = String(req.query.category || "")
    .trim()
    .toLowerCase();
  const sort = String(req.query.sort || "featured");
  const brand = String(req.query.brand || "").trim().toLowerCase();
  const minPrice = numberOrNull(req.query.minPrice);
  const maxPrice = numberOrNull(req.query.maxPrice);
  const minRating = numberOrNull(req.query.minRating);
  const inStockOnly = req.query.inStock === "1";
  const page = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
  const limit = Math.min(
    60,
    Math.max(1, parseInt(req.query.limit || "24", 10) || 24)
  );
  const searchableFields = [
    "product_id",
    "name",
    "brand",
    "description",
    "tags",
    "product_type",
    "category",
    "sub_category",
    "color",
  ];
  const filtered = products.filter((p) => {
    const matchesSearch =
      !q ||
      searchableFields.some((field) =>
        String(p[field] || "")
          .toLocaleLowerCase()
          .includes(q)
      );
    const matchesCategory =
      !category || String(p.category || "").toLocaleLowerCase() === category;
    const matchesBrand = !brand || String(p.brand || "").toLocaleLowerCase() === brand;
    const matchesMinPrice = minPrice == null || (p.price != null && p.price >= minPrice);
    const matchesMaxPrice = maxPrice == null || (p.price != null && p.price <= maxPrice);
    const matchesRating = minRating == null || (p.rating != null && p.rating >= minRating);
    const matchesStock = !inStockOnly || (p.stock != null && p.stock > 0);
    return matchesSearch && matchesCategory && matchesBrand && matchesMinPrice && matchesMaxPrice && matchesRating && matchesStock;
  });
  const sorters = {
    "price-asc": (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
    "price-desc": (a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity),
    "rating-desc": (a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity),
    popular: (a, b) =>
      (Number(b.review_count) || 0) +
      (b.is_bestseller ? 100 : 0) -
      ((Number(a.review_count) || 0) + (a.is_bestseller ? 100 : 0)),
  };
  const sorted = [...filtered];
  if (sorters[sort]) sorted.sort(sorters[sort]);
  res.json({
    products: sorted.slice((page - 1) * limit, page * limit),
    total: sorted.length,
    page,
    limit,
    pages: Math.ceil(sorted.length / limit),
    sort: sorters[sort] ? sort : "featured",
  });
});
app.get("/api/products/:id", (req, res) => {
  const product = products.find((p) => p.product_id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json(product);
});
app.get("/api/recommendations/:id", async (req, res) => {
  const product = products.find((p) => p.product_id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });
  const base =
    process.env.RECOMMENDATION_SERVICE_URL || "http://127.0.0.1:5000";
  const limit = Math.min(
    20,
    Math.max(1, parseInt(req.query.limit || "5", 10) || 5)
  );
  try {
    const response = await fetch(
      `${base}/recommend/${encodeURIComponent(req.params.id)}?limit=${limit}`,
      // Allow a free Render recommendation service time to wake from sleep.
      { signal: AbortSignal.timeout(60000) }
    );
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    res.json(data);
  } catch (error) {
    res
      .status(503)
      .json({
        error: "Recommendation service is unavailable",
        detail:
          error.name === "TimeoutError" ? "Request timed out" : error.message,
      });
  }
});
app.listen(port, "0.0.0.0", () =>
  console.log(`Product API listening on http://localhost:${port}`)
);
