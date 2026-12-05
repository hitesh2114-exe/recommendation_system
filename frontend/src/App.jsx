import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Heart,
  Search,
  Sparkles,
  Star,
  Truck,
  X,
} from "lucide-react";
import "./score.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const money = (value) =>
  value == null
    ? "Price unavailable"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value);
const imageFallback =
  "https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=80";
const readRoute = () => {
  const match = window.location.hash.match(/^#\/product\/(.+)$/);
  if (match) {
    try {
      return { page: "product", productId: decodeURIComponent(match[1]) };
    } catch {
      return { page: "product", productId: match[1] };
    }
  }
  return { page: window.location.hash === "#/shop" ? "shop" : "home" };
};

function ProductCard({ product, onOpen, score }) {
  const [liked, setLiked] = useState(false);
  return (
    <article className="product-card" onClick={() => onOpen(product)}>
      <div className="product-image-wrap">
        <img
          src={product.image_url || imageFallback}
          alt={product.name}
          onError={(e) => {
            e.currentTarget.src = imageFallback;
          }}
        />
        <button
          className={`heart ${liked ? "liked" : ""}`}
          aria-label="Save product"
          onClick={(e) => {
            e.stopPropagation();
            setLiked(!liked);
          }}
        >
          <Heart size={17} fill={liked ? "currentColor" : "none"} />
        </button>
        {product.discount_percent > 0 && (
          <span className="discount">
            -{Math.round(product.discount_percent)}%
          </span>
        )}
        {score != null && (
          <span className="match">
            <Sparkles size={12} /> {Math.round(score * 100)}% match
          </span>
        )}
      </div>
      <div className="product-meta">
        <div className="brand">
          {product.brand || product.product_type || "CURATED"}
        </div>
        <h3>{product.name}</h3>
        <div className="card-bottom">
          <div>
            <strong>{money(product.price)}</strong>
            {product.mrp > product.price && <del>{money(product.mrp)}</del>}
          </div>
          <span className="rating">
            <Star size={13} fill="currentColor" />{" "}
            {Number(product.rating || 0).toFixed(1)}
          </span>
        </div>
        {score != null && (
          <details
            className="score-breakdown"
            onClick={(e) => e.stopPropagation()}
          >
            <summary>Why this match?</summary>
            <span>
              Description {Math.round(product.description_similarity * 100)}% ·
              Category {Math.round(product.category_similarity * 100)}%
            </span>
            <span>
              Rating {Math.round(product.rating_score * 100)}% · Price{" "}
              {Math.round(product.price_similarity * 100)}%
            </span>
            <span>
              Popularity {Math.round(product.popularity_score * 100)}%
            </span>
          </details>
        )}
      </div>
    </article>
  );
}

function App() {
  const [products, setProducts] = useState([]),
    [categories, setCategories] = useState([]),
    [brands, setBrands] = useState([]),
    [activeCategory, setActiveCategory] = useState(""),
    [search, setSearch] = useState(""),
    [sortBy, setSortBy] = useState("featured"),
    [brandFilter, setBrandFilter] = useState(""),
    [minPrice, setMinPrice] = useState(""),
    [maxPrice, setMaxPrice] = useState(""),
    [minRating, setMinRating] = useState(""),
    [inStockOnly, setInStockOnly] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(null),
    [recommendations, setRecommendations] = useState([]),
    [recLoading, setRecLoading] = useState(false),
    [recError, setRecError] = useState("");
  const [total, setTotal] = useState(0);
  const [route, setRoute] = useState(readRoute);
  const catalogScrollY = useRef(0);
  const shouldRestoreCatalogScroll = useRef(false);
  const productRequestId = useRef(0);
  const productsRef = useRef(products);
  const selectedRef = useRef(selected);
  productsRef.current = products;
  selectedRef.current = selected;
  const searchQuery = route.page === "shop" ? search : "";
  useEffect(() => {
    fetch(`${API}/api/categories`)
      .then((r) => r.json())
      .then(setCategories)
      .catch(() => {});
    fetch(`${API}/api/brands`)
      .then((r) => r.json())
      .then(setBrands)
      .catch(() => {});
  }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: "1", limit: "24" });
    if (searchQuery) params.set("search", searchQuery);
    if (activeCategory) params.set("category", activeCategory);
    if (sortBy !== "featured") params.set("sort", sortBy);
    if (brandFilter) params.set("brand", brandFilter);
    if (minPrice !== "") params.set("minPrice", minPrice);
    if (maxPrice !== "") params.set("maxPrice", maxPrice);
    if (minRating) params.set("minRating", minRating);
    if (inStockOnly) params.set("inStock", "1");
    fetch(`${API}/api/products?${params}`)
      .then((r) => {
        if (!r.ok) throw new Error("Could not load products");
        return r.json();
      })
      .then((d) => {
        if (alive) {
          setProducts(d.products || []);
          setTotal(d.total || 0);
        }
      })
      .catch(
        () =>
          alive &&
          setError(
            "We could not reach the product catalog. Make sure the backend is running."
          )
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [
    searchQuery,
    activeCategory,
    sortBy,
    brandFilter,
    minPrice,
    maxPrice,
    minRating,
    inStockOnly,
    route.page,
  ]);
  const loadProductById = async (productId) => {
    const requestId = ++productRequestId.current;
    let product = null;
    shouldRestoreCatalogScroll.current = false;
    setRecLoading(true);
    setRecError("");
    setRecommendations([]);
    try {
      product = productsRef.current.find(
        (item) => item.product_id === productId
      );
      if (!product) {
        const productResponse = await fetch(
          `${API}/api/products/${encodeURIComponent(productId)}`
        );
        if (!productResponse.ok) throw new Error("Product not found");
        product = await productResponse.json();
      }
      if (requestId !== productRequestId.current) return;
      setSelected(product);
      const recommendationResponse = await fetch(
        `${API}/api/recommendations/${encodeURIComponent(productId)}`
      );
      const recommendationData = await recommendationResponse.json();
      if (!recommendationResponse.ok) {
        throw new Error(
          recommendationData.error || "Recommendations unavailable"
        );
      }
      if (requestId === productRequestId.current) {
        setRecommendations(recommendationData.recommendations || []);
      }
    } catch (error) {
      if (requestId === productRequestId.current) {
        if (!product) {
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}`
          );
          setSelected(null);
          setRoute({ page: "home" });
        } else {
          setRecError(error.message || "Recommendations are unavailable.");
        }
      }
    } finally {
      if (requestId === productRequestId.current) setRecLoading(false);
    }
  };
  useEffect(() => {
    const syncProductRoute = () => {
      const routeMatch = window.location.hash.match(/^#\/product\/(.+)$/);
      if (routeMatch) {
        let productId;
        try {
          productId = decodeURIComponent(routeMatch[1]);
        } catch {
          productId = routeMatch[1];
        }
        setRoute({ page: "product", productId });
        void loadProductById(productId);
        return;
      }
      productRequestId.current += 1;
      if (selectedRef.current) shouldRestoreCatalogScroll.current = true;
      setRoute({ page: window.location.hash === "#/shop" ? "shop" : "home" });
      setSelected(null);
      setRecommendations([]);
      setRecLoading(false);
    };
    window.addEventListener("popstate", syncProductRoute);
    syncProductRoute();
    return () => window.removeEventListener("popstate", syncProductRoute);
  }, []);
  useLayoutEffect(() => {
    if (route.page === "product") {
      window.scrollTo(0, 0);
    } else if (shouldRestoreCatalogScroll.current) {
      window.scrollTo(0, catalogScrollY.current);
      shouldRestoreCatalogScroll.current = false;
    } else {
      window.scrollTo(0, 0);
    }
  }, [route]);
  const openProduct = (product) => {
    if (selected?.product_id === product.product_id) return;
    if (!selected) catalogScrollY.current = window.scrollY;
    const fromProductId = selected?.product_id || null;
    const route = `#/product/${encodeURIComponent(product.product_id)}`;
    window.history.pushState(
      {
        curioProduct: true,
        productId: product.product_id,
        fromProductId,
        fromPage: route.page,
      },
      "",
      route
    );
    setRoute({ page: "product", productId: product.product_id });
    void loadProductById(product.product_id);
  };
  const closeProduct = () => {
    if (window.history.state?.curioProduct) {
      window.history.back();
      return;
    }
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`
    );
    productRequestId.current += 1;
    shouldRestoreCatalogScroll.current = false;
    setSelected(null);
    setRoute({ page: "home" });
  };
  const goHome = () => {
    if (route.page === "home") {
      window.scrollTo(0, 0);
      return;
    }
    window.history.pushState(
      { curioProduct: false },
      "",
      `${window.location.pathname}${window.location.search}`
    );
    productRequestId.current += 1;
    shouldRestoreCatalogScroll.current = false;
    setSelected(null);
    setRoute({ page: "home" });
  };
  const navigateToShop = () => {
    if (route.page === "shop") {
      window.scrollTo(0, 0);
      return;
    }
    window.history.pushState({ curioPage: "shop" }, "", "#/shop");
    setSelected(null);
    setRoute({ page: "shop" });
  };
  const browseCategory = (category) => {
    setActiveCategory(category);
    setSearch("");
    setBrandFilter("");
    setMinPrice("");
    setMaxPrice("");
    setMinRating("");
    setInStockOnly(false);
    setSortBy("featured");
    window.history.pushState({ curioPage: "shop", category }, "", "#/shop");
    setSelected(null);
    setRoute({ page: "shop" });
  };
  const title = useMemo(
    () => activeCategory || "Thoughtful finds, made for you",
    [activeCategory]
  );
  return (
    <div className="app-shell">
      <div className="announcement">
        A little inspiration, delivered to your screen <span>✦</span> Find your
        next favorite
      </div>
      <header className="header">
        <a
          className="logo"
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            goHome();
          }}
        >
          <span className="logo-mark">c</span> curio
          <span className="logo-dot">.</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button
            className={route.page === "home" ? "active" : ""}
            onClick={goHome}
          >
            Home
          </button>
          <button
            className={route.page === "shop" ? "active" : ""}
            onClick={navigateToShop}
          >
            Shop
          </button>
        </nav>
        <form
          className="search-box"
          onSubmit={(e) => {
            e.preventDefault();
            navigateToShop();
          }}
        >
          <button
            className="search-submit"
            type="submit"
            aria-label="Show search results"
          >
            <Search size={18} />
          </button>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, brands, and more"
            aria-label="Search products"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </form>
        <div className="header-note">
          <Sparkles size={16} /> A better kind of browsing
        </div>
      </header>
      {!selected ? (
        <main id="top">
          {route.page === "home" && (
            <>
              <section className="hero">
                <div className="hero-copy">
                  <span className="eyebrow">
                    <Sparkles size={14} /> YOUR NEW WAY TO DISCOVER
                  </span>
                  <h1>
                    Good things
                    <br />
                    find their way <em>to you.</em>
                  </h1>
                  <p>
                    Meet pieces picked for the way you live. Start with what you
                    love — we’ll find what fits.
                  </p>
                  <button
                    type="button"
                    className="hero-button"
                    onClick={navigateToShop}
                  >
                    Explore the collection <ArrowRight size={16} />
                  </button>
                  <div className="hero-proof">
                    <div className="avatar-stack">
                      <i>J</i>
                      <i>M</i>
                      <i>A</i>
                    </div>
                    <span>
                      <b>Thoughtfully chosen</b>
                      <br />
                      for curious people like you
                    </span>
                  </div>
                </div>
                <div className="hero-image">
                  <img src="https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=1500&q=85" />
                  <div className="hero-caption">
                    <span className="caption-icon">✳</span>
                    <div>
                      <b>Little details. Big joy.</b>
                      <small>Discover your everyday favorite</small>
                    </div>
                    <ArrowUpRight size={18} />
                  </div>
                  <div className="hero-stamp">
                    MADE TO
                    <br />
                    BE FOUND <span>✦</span>
                  </div>
                </div>
              </section>
              <div className="benefits">
                <span>
                  <Sparkles size={16} /> Curated to your taste
                </span>
                <i />
                <span>
                  <Truck size={16} /> Easy everyday finds
                </span>
                <i />
                <span>
                  <Heart size={16} /> Products worth loving
                </span>
              </div>
              <section className="discover-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">A GOOD PLACE TO START</span>
                    <h2>Find your kind of thing</h2>
                    <p>Explore the collection by category and see what catches your eye.</p>
                  </div>
                  <button className="view-all-link" onClick={navigateToShop}>
                    Explore everything <ArrowRight size={15} />
                  </button>
                </div>
                <div className="category-tiles">
                  {categories.slice(0, 6).map((category, index) => (
                    <button
                      className={`category-tile tile-${index % 6}`}
                      key={category}
                      onClick={() => browseCategory(category)}
                    >
                      <span className="tile-index">0{index + 1}</span>
                      <span className="tile-name">{category}</span>
                      <span className="tile-link">Explore category <ArrowUpRight size={14} /></span>
                      <span className="tile-orb" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
              <section className="featured-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">A FEW GOOD FINDS</span>
                    <h2>Start with something lovely</h2>
                    <p>
                      A small preview of the collection, chosen to get you
                      inspired.
                    </p>
                  </div>
                  <button className="view-all-link" onClick={navigateToShop}>
                    View all products <ArrowRight size={15} />
                  </button>
                </div>
                {loading ? (
                  <div className="product-grid">
                    {Array.from({ length: 4 }, (_, i) => (
                      <div className="skeleton" key={i} />
                    ))}
                  </div>
                ) : products.length ? (
                  <div className="product-grid featured-grid">
                    {products.slice(0, 4).map((product) => (
                      <ProductCard
                        key={product.product_id}
                        product={product}
                        onOpen={openProduct}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    The collection is taking a moment to load.
                  </div>
                )}
                <button className="featured-cta" onClick={navigateToShop}>
                  Browse the full collection <ArrowRight size={16} />
                </button>
              </section>
              <section className="how-section">
                <div className="how-intro">
                  <span className="eyebrow"><Sparkles size={13} /> A LITTLE ABOUT THE MAGIC</span>
                  <h2>Recommendations with a reason.</h2>
                  <p>Pick a product you like and Curio looks for other in-stock finds with a similar feel.</p>
                  <button className="view-all-link" onClick={navigateToShop}>
                    Find a product to start <ArrowRight size={15} />
                  </button>
                </div>
                <div className="how-steps">
                  <article><span>01</span><div><b>Similar details</b><p>Names, descriptions, brands, tags, and product types carry the most weight.</p></div><strong>50%</strong></article>
                  <article><span>02</span><div><b>Category fit</b><p>Products in the same category and subcategory receive a stronger match.</p></div><strong>20%</strong></article>
                  <article><span>03</span><div><b>Helpful signals</b><p>Rating, comparable price, and popularity help refine the final ranking.</p></div><strong>10% each</strong></article>
                </div>
              </section>
              <section className="home-cta">
                <span className="eyebrow">YOUR NEXT FAVORITE IS OUT THERE</span>
                <h2>Take a look around.</h2>
                <p>Browse the full collection and let a good find lead to another.</p>
                <button className="hero-button" onClick={navigateToShop}>
                  Visit the shop <ArrowRight size={16} />
                </button>
                <span className="cta-sparkle" aria-hidden="true">✳</span>
              </section>
            </>
          )}
          {route.page === "shop" && (
            <>
              <section className="shop-section" id="shop">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">
                      {search ? "SEARCH RESULTS" : "THE GOOD STUFF"}
                    </span>
                    <h2>{search ? `Results for “${search}”` : title}</h2>
                    <p>
                      {search
                        ? `${total} ${
                            total === 1 ? "product" : "products"
                          } found across names, brands, descriptions, categories, and tags.`
                        : "Fresh finds to make your everyday a little more you."}
                    </p>
                  </div>
                  <span className="result-count">
                    {loading ? "SEARCHING…" : `${total} FINDS`}
                  </span>
                </div>
                <div className="filters">
                  <button
                    className={!activeCategory ? "active" : ""}
                    onClick={() => setActiveCategory("")}
                  >
                    Everything
                  </button>
                  {categories.map((c) => (
                    <button
                      className={activeCategory === c ? "active" : ""}
                      key={c}
                      onClick={() => setActiveCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="filter-controls">
                  <label>
                    Brand
                    <select
                      value={brandFilter}
                      onChange={(event) => setBrandFilter(event.target.value)}
                    >
                      <option value="">All brands</option>
                      {brands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="price-filter">
                    <span>Price range</span>
                    <div>
                      <label className="visually-hidden" htmlFor="min-price">
                        Minimum price
                      </label>
                      <input
                        id="min-price"
                        type="number"
                        min="0"
                        inputMode="numeric"
                        placeholder="Min ₹"
                        value={minPrice}
                        onChange={(event) => setMinPrice(event.target.value)}
                      />
                      <span>to</span>
                      <label className="visually-hidden" htmlFor="max-price">
                        Maximum price
                      </label>
                      <input
                        id="max-price"
                        type="number"
                        min="0"
                        inputMode="numeric"
                        placeholder="Max ₹"
                        value={maxPrice}
                        onChange={(event) => setMaxPrice(event.target.value)}
                      />
                    </div>
                  </div>
                  <label>
                    Minimum rating
                    <select
                      value={minRating}
                      onChange={(event) => setMinRating(event.target.value)}
                    >
                      <option value="">Any rating</option>
                      <option value="3">3 stars & up</option>
                      <option value="4">4 stars & up</option>
                      <option value="4.5">4.5 stars & up</option>
                    </select>
                  </label>
                  <label className="stock-filter">
                    <input
                      type="checkbox"
                      checked={inStockOnly}
                      onChange={(event) => setInStockOnly(event.target.checked)}
                    />
                    In stock only
                  </label>
                  {(brandFilter ||
                    minPrice ||
                    maxPrice ||
                    minRating ||
                    inStockOnly) && (
                    <button
                      className="clear-filters"
                      onClick={() => {
                        setBrandFilter("");
                        setMinPrice("");
                        setMaxPrice("");
                        setMinRating("");
                        setInStockOnly(false);
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
                <div className="sort-row">
                  <label htmlFor="product-sort">Sort by</label>
                  <select
                    id="product-sort"
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value)}
                  >
                    <option value="featured">Featured</option>
                    <option value="price-asc">Price: low to high</option>
                    <option value="price-desc">Price: high to low</option>
                    <option value="rating-desc">Highest rated</option>
                    <option value="popular">Most popular</option>
                  </select>
                </div>
                {error ? (
                  <div className="empty-state">{error}</div>
                ) : loading ? (
                  <div className="product-grid">
                    {Array.from({ length: 8 }, (_, i) => (
                      <div className="skeleton" key={i} />
                    ))}
                  </div>
                ) : products.length ? (
                  <div className="product-grid">
                    {products.map((p) => (
                      <ProductCard
                        key={p.product_id}
                        product={p}
                        onOpen={openProduct}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    No products found. Try another search or category.
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      ) : (
        <main className="detail-page">
          <button className="back-button" onClick={closeProduct}>
            <ArrowLeft size={16} />
            {window.history.state?.fromProductId
              ? "Back to previous product"
              : window.history.state?.fromPage === "home"
              ? "Back to home"
              : "Back to products"}
          </button>
          <div className="detail-grid">
            <div className="detail-image">
              <img
                src={selected.image_url || imageFallback}
                onError={(e) => {
                  e.currentTarget.src = imageFallback;
                }}
                alt={selected.name}
              />
              <span className="image-note">
                <Sparkles size={14} /> Picked with curiosity
              </span>
            </div>
            <div className="detail-copy">
              <span className="eyebrow">
                {selected.category || "A CURIO FIND"}
                {selected.sub_category ? ` / ${selected.sub_category}` : ""}
              </span>
              <div className="detail-brand">{selected.brand}</div>
              <h1>{selected.name}</h1>
              <div className="detail-rating">
                <Star size={16} fill="currentColor" />{" "}
                <b>{Number(selected.rating || 0).toFixed(1)}</b>
                <span>({selected.review_count || 0} reviews)</span>
              </div>
              <div className="detail-price">
                {money(selected.price)}
                {selected.mrp > selected.price && (
                  <>
                    <del>{money(selected.mrp)}</del>
                    <span className="save-pill">
                      Save {Math.round(selected.discount_percent || 0)}%
                    </span>
                  </>
                )}
              </div>
              <p className="description">
                {selected.description || "A thoughtful find for your everyday."}
              </p>
              <div className={`stock ${selected.stock > 0 ? "" : "out"}`}>
                <i />{" "}
                {selected.stock > 0
                  ? `In stock · ${selected.stock} available`
                  : "Currently out of stock"}
              </div>
              <div className="detail-tags">
                {String(selected.tags || "")
                  .split("|")
                  .filter(Boolean)
                  .slice(0, 5)
                  .map((t) => (
                    <span key={t}>{t}</span>
                  ))}
              </div>
              <div className="detail-callout">
                <Sparkles size={18} />
                <span>
                  <b>Picked for you</b>
                  <small>See how this find connects to your taste below.</small>
                </span>
              </div>
            </div>
          </div>
          <section className="recommend-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  <Sparkles size={13} /> A LITTLE MORE LIKE THIS
                </span>
                <h2>Made for your kind of taste</h2>
                <p>Thoughtful recommendations, matched to what you love.</p>
              </div>
              <span className="result-count">
                {recommendations.length} MATCHES
              </span>
            </div>
            {recLoading ? (
              <div className="loading-line">
                <span className="spinner" /> Finding your next favorite…
              </div>
            ) : recError ? (
              <div className="empty-state">{recError}</div>
            ) : recommendations.length ? (
              <>
                <div className="product-grid rec-grid">
                  {recommendations.map((p) => (
                    <ProductCard
                      key={p.product_id}
                      product={p}
                      onOpen={openProduct}
                      score={p.hybrid_score}
                    />
                  ))}
                </div>
                <div className="score-note">
                  <Sparkles size={14} />
                  <span>
                    Each match blends description (50%), category (20%), rating,
                    price, and popularity (10% each). Select a match to see its
                    individual score breakdown.
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state">
                No in-stock recommendations for this item yet.
              </div>
            )}
          </section>
        </main>
      )}
      <footer>
        <a
          className="logo"
          href="#top"
          onClick={(event) => {
            event.preventDefault();
            goHome();
          }}
        >
          <span className="logo-mark">c</span> curio
          <span className="logo-dot">.</span>
        </a>
        <span>Find the things that feel like you.</span>
        <span>Made with a little curiosity ✦</span>
      </footer>
    </div>
  );
}
export default App;
