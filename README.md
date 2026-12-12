# Curio — Hybrid E-commerce Product Recommendation System

A local academic demonstration built from the supplied `products.xlsx` (302 products, 18 columns). It has a React/Vite storefront, an Express catalog API, and a separate Flask recommendation service. Recommendations are calculated from the workbook at runtime; no recommendation results or product records are hardcoded.

The storefront opens on a home page with a small featured selection; the full catalog is on a separate Shop page. Product details use their own `#/product/<product_id>` URL, so browser back/forward and the in-app back button follow the product browsing history, including moving from one product to a recommended product.

## Project structure

```text
frontend/                 React + Vite storefront
backend/                  Express product and recommendation proxy APIs
recommendation-engine/    Flask API and hybrid recommendation algorithm
products.xlsx             Original product source
```

The workbook columns are `product_id`, `name`, `product_type`, `description`, `category`, `sub_category`, `brand`, `tags`, `color`, `price`, `mrp`, `discount_percent`, `rating`, `review_count`, `stock`, `is_bestseller`, `added_date`, and `image_url`. Browsing includes the source catalog as provided. Out-of-stock items are excluded from recommendations.

## Deployed services

- Storefront: [https://recommendation-system-w5m5.onrender.com/](https://recommendation-system-w5m5.onrender.com/)
- Recommendation engine health: [https://recommendation-engine-2wzo.onrender.com/health](https://recommendation-engine-2wzo.onrender.com/health)
- Example recommendation response: [https://recommendation-engine-2wzo.onrender.com/recommend/P1174?limit=5](https://recommendation-engine-2wzo.onrender.com/recommend/P1174?limit=5)
- Backend health: [https://recommendation-system-backend-7lc7.onrender.com/health](https://recommendation-system-backend-7lc7.onrender.com/health)
- Product catalog API: [https://recommendation-system-backend-7lc7.onrender.com/api/products](https://recommendation-system-backend-7lc7.onrender.com/api/products)
- Backend recommendations API: [https://recommendation-system-backend-7lc7.onrender.com/api/recommendations/P1174](https://recommendation-system-backend-7lc7.onrender.com/api/recommendations/P1174)

## Run locally

Requirements: Node.js 18+ and Python 3.10+.

1. Start the recommendation service in a terminal:

   ```powershell
   cd recommendation-engine
   py -m venv .venv
   .venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   python app.py
   ```

   It listens on `http://localhost:5000`. Set `DATASET_PATH` to use a different workbook.

2. Start the Express API in another terminal:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

   It loads the root `products.xlsx` and listens on `http://localhost:4000`. The development command reloads the API when its files change; restart an already-running backend once to load the latest filter endpoints.

3. Start the storefront in another terminal:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open `http://localhost:5173`.

## APIs

- `GET /health` — Flask readiness and loaded product count
- `GET /recommend/<product_id>?limit=5` — selected product, configurable weights, top matches, and component scores
- `GET /api/products?search=&category=&brand=&minPrice=&maxPrice=&minRating=&inStock=1&sort=featured&page=1&limit=24` — catalog, filters, sorting, and pagination metadata. Sort values: `featured`, `price-asc`, `price-desc`, `rating-desc`, and `popular`.
- `GET /api/products/:id` — product details
- `GET /api/categories` — available categories
- `GET /api/recommendations/:id?limit=5` — Express proxy to Flask

## Recommendation method

The engine combines TF-IDF cosine similarity across name, description, brand, tags, product type, and subcategory (50%); category/subcategory match (20%); normalized candidate rating (10%); log-price distance similarity (10%); and log-normalized review count plus a bestseller boost (10%). Weights are defined in `recommendation-engine/engine.py` and normalized at startup. Products with missing fields receive safe neutral values for numeric comparisons. The selected item and out-of-stock candidates are excluded. Results are sorted by hybrid score and include all five component scores.

## Validation notes

The workbook structure was inspected directly. This environment has Node.js but no installed Python interpreter, so the Flask service and end-to-end browser flow could not be run here. Install the stated dependencies using the steps above to start the complete application. Product images depend on the source URLs being reachable.
