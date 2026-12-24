CREATE TABLE stock_items (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	price_cents INTEGER,
	bought_on TEXT NOT NULL,
	expires_on TEXT,
	step TEXT NOT NULL DEFAULT 'price'
);