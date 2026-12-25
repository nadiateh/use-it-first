const telegram = window.Telegram.WebApp;
const find = (selector) => document.querySelector(selector);

const content = find("#content");
const notice = find("#notice");
const buyDialog = find("#buy-dialog");
const stockDialog = find("#stock-dialog");
const tabs = document.querySelectorAll("nav button");

let overview;
let currentTab = "home";
let selectedItem;
let busy = false;

function element(tag, text, className = "") {
	const node = document.createElement(tag);
	node.textContent = text;
	node.className = className;
	return node;
}

function button(text, className, onClick) {
	const node = element("button", text, className);
	node.type = "button";
	node.addEventListener("click", onClick);
	return node;
}

function buildList(items, buildRow) {
	const list = document.createElement("ul");
	for (const item of items) {
		const row = document.createElement("li");
		row.append(...buildRow(item));
		list.append(row);
	}
	return list;
}

// Talking to the server

async function callApi(path, values) {
	const options = { headers: { Authorization: `tma ${telegram.initData}` } };
	if (values) {
		options.method = "POST";
		options.body = new URLSearchParams(values);
	}

	const response = await fetch(`/api/${path}`, options);
	if (response.status === 401) {
		throw new Error("This app is private. Close it and open it again from your own bot.");
	}
	if (response.status === 400) {
		const { error } = await response.json();
		throw new Error(error);
	}
	if (!response.ok) {
		throw new Error("That didn't work. Check your connection and try again.");
	}
	return response.json();
}

async function save(path, values, showProblem) {
	if (busy) {
		return false;
	}
	busy = true;
	showProblem("");
	try {
		overview = await callApi(path, values);
		show(currentTab);
		return true;
	} catch (error) {
		showProblem(error.message);
		return false;
	} finally {
		busy = false;
	}
}

// Home tab

function daysText(days) {
	if (days < 0) {
		return "Expired";
	}
	if (days === 0) {
		return "Today";
	}
	return days === 1 ? "1 day" : `${days} days`;
}

function daysColor(days) {
	if (days > 7) {
		return "";
	}
	return days <= 0 ? "now" : "soon";
}

function buildStockRow(item) {
	const row = button("", "row", () => {
		selectedItem = item;
		find("#stock-title").textContent = item.name;
		stockDialog.querySelector(".problem").textContent = "";
		stockDialog.showModal();
	});
	row.append(element("span", item.name, "name"));
	if (item.daysLeft !== null) {
		row.append(element("span", daysText(item.daysLeft), `days ${daysColor(item.daysLeft)}`));
	}
	return [row];
}

function showHome() {
	const useFirst = overview.stock.filter((item) => item.daysLeft !== null && item.daysLeft <= 7);
	const others = overview.stock.filter((item) => !useFirst.includes(item));

	content.append(element("h1", "Use these first"));
	if (useFirst.length > 0) {
		content.append(element("p", "Tap an item when it's finished or thrown away.", "summary"));
		content.append(element("h2", "This week"), buildList(useFirst, buildStockRow));
	} else {
		content.append(element("p", "Nothing expires in the next 7 days.", "summary"));
	}
	if (others.length > 0) {
		content.append(element("h2", "Also at home"), buildList(others, buildStockRow));
	}
}

// Groceries tab

function buildGroceryRow(item) {
	const problem = find("#add-problem");
	const remove = button("×", "remove", () =>
		save("remove", { id: item.id }, (text) => {
			problem.textContent = text;
		}),
	);
	remove.ariaLabel = `Remove ${item.name}`;

	const bought = button("Bought", "bought", () => {
		selectedItem = item;
		buyDialog.querySelector("form").reset();
		find("#buy-title").textContent = item.name;
		buyDialog.querySelector(".problem").textContent = "";
		buyDialog.showModal();
	});
	return [element("span", item.name, "name"), bought, remove];
}

function buildAddForm() {
	const form = element("form", "", "add");
	const input = document.createElement("input");
	input.name = "names";
	input.ariaLabel = "Items to add";
	input.placeholder = "Rice, shampoo, eggs";
	input.autocomplete = "off";

	const submit = element("button", "Add", "primary");
	const problem = element("p", "", "problem");
	problem.id = "add-problem";
	problem.role = "alert";

	form.append(input, submit, problem);
	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		const added = await save("add", { names: input.value }, (text) => {
			problem.textContent = text;
		});
		if (added) {
			find(".add input").focus();
		}
	});
	return form;
}

function showGroceries() {
	const count = overview.groceries.length;
	content.append(element("h1", "Grocery list"));
	content.append(element("p", count === 1 ? "1 item to buy" : `${count} items to buy`, "summary"));
	content.append(buildAddForm());
	if (count > 0) {
		content.append(buildList(overview.groceries, buildGroceryRow));
	}
}

// Insights tab

function monthName(month) {
	const date = new Date(`${month}-01T00:00:00Z`);
	return date.toLocaleDateString("en", { month: "short", timeZone: "UTC" });
}

function buildTotals(insights) {
	const totals = element("div", "", "totals");
	for (const [label, months] of [
		["Spent this month", insights.spent],
		["Wasted this month", insights.wasted],
	]) {
		const card = document.createElement("div");
		card.append(element("span", label, "summary"), element("strong", months.at(-1).text));
		totals.append(card);
	}
	return totals;
}

function buildChart(title, months, color) {
	const highest = Math.max(...months.map((month) => month.cents));
	const chart = element("table", "", `chart ${color}`);
	chart.append(element("caption", title));

	for (const month of months) {
		const row = chart.insertRow();
		const label = element("th", monthName(month.month));
		label.scope = "row";
		const bar = element("div", "", "bar");
		bar.style.width = `${(month.cents / highest) * 100}%`;
		row.append(label);
		row.insertCell().append(bar);
		row.insertCell().textContent = month.text;
	}
	return chart;
}

function buildRunningOutRow(item) {
	const details = element("div", "", "name");
	const guess = item.daysLeft > 0 ? `About ${daysText(item.daysLeft)} left` : "May be finished";
	details.append(element("div", item.name), element("div", guess, "summary"));

	const add = button("Add to list", "bought", async () => {
		selectedItem = item;
		await save("add", { names: item.name }, (text) => {
			find("#insights-problem").textContent = text;
		});
	});
	return [details, add];
}

function hasData(months) {
	return months.some((month) => month.cents > 0);
}

function drawInsights(insights) {
	const problem = element("p", "", "problem");
	problem.id = "insights-problem";
	problem.role = "alert";

	content.replaceChildren(element("h1", "Insights"), buildTotals(insights), problem);

	content.append(element("h2", "May run out soon"));
	if (insights.runningOut.length > 0) {
		content.append(buildList(insights.runningOut, buildRunningOutRow));
	} else {
		const text = "Nothing right now. Predictions start after you finish the same item twice.";
		content.append(element("p", text, "summary"));
	}

	if (hasData(insights.spent)) {
		content.append(buildChart("Spending by month", insights.spent, "green"));
	}
	if (hasData(insights.wasted)) {
		content.append(buildChart("Waste by month", insights.wasted, "orange"));
	}
	if (insights.mostThrown.length > 0) {
		const buildRow = (item) => [
			element("span", item.name, "name"),
			element("span", item.times === 1 ? "Once" : `${item.times} times`, "days"),
		];
		content.append(element("h2", "Thrown away most in 6 months"));
		content.append(buildList(insights.mostThrown, buildRow));
	}
}

async function showInsights() {
	content.append(element("h1", "Insights"), element("p", "Adding up your groceries…", "message"));
	try {
		const insights = await callApi("insights");
		if (currentTab === "insights") {
			drawInsights(insights);
		}
	} catch (error) {
		if (currentTab === "insights") {
			content.replaceChildren(element("h1", "Insights"), element("p", error.message, "message"));
		}
	}
}

// Dialogs and notice

function addDays(date, days) {
	const result = new Date(`${date}T00:00:00Z`);
	result.setUTCDate(result.getUTCDate() + days);
	return result.toISOString().slice(0, 10);
}

for (const choice of buyDialog.querySelectorAll("[data-days]")) {
	choice.addEventListener("click", () => {
		find("#expires-on").value = addDays(overview.today, Number(choice.dataset.days));
	});
}

buyDialog.querySelector("form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const values = { id: selectedItem.id, price: find("#price").value, expiresOn: "" };
	values.expiresOn = find("#expires-on").value;
	const saved = await save("buy", values, (text) => {
		buyDialog.querySelector(".problem").textContent = text;
	});
	if (saved) {
		buyDialog.close();
	}
});

for (const choice of stockDialog.querySelectorAll("[data-outcome]")) {
	choice.addEventListener("click", async () => {
		const { outcome } = choice.dataset;
		const saved = await save(outcome, { id: selectedItem.id }, (text) => {
			stockDialog.querySelector(".problem").textContent = text;
		});
		if (saved) {
			stockDialog.close();
			showNotice(`${selectedItem.name}: ${outcome === "finished" ? "finished" : "thrown away"}`);
		}
	});
}

for (const close of document.querySelectorAll("[data-close]")) {
	close.addEventListener("click", () => close.closest("dialog").close());
}

function showNotice(text) {
	notice.querySelector("span").textContent = text;
	notice.hidden = false;
}

notice.querySelector("button").addEventListener("click", async () => {
	const saved = await save("add", { names: selectedItem.name }, (text) => {
		notice.querySelector("span").textContent = text || notice.querySelector("span").textContent;
	});
	if (saved) {
		notice.hidden = true;
	}
});

// Starting the app

function show(tab) {
	currentTab = tab;
	for (const item of tabs) {
		item.setAttribute("aria-pressed", String(item.dataset.tab === tab));
	}
	content.replaceChildren();
	if (tab === "home") {
		showHome();
	} else if (tab === "groceries") {
		showGroceries();
	} else {
		void showInsights();
	}
}

for (const item of tabs) {
	item.addEventListener("click", () => {
		if (overview) {
			notice.hidden = true;
			show(item.dataset.tab);
			window.scrollTo(0, 0);
		}
	});
}

function followTheme() {
	document.documentElement.classList.toggle("dark", telegram.colorScheme === "dark");
}

followTheme();
telegram.onEvent("themeChanged", followTheme);
telegram.ready();
telegram.expand();

try {
	overview = await callApi("overview");
	show("home");
} catch (error) {
	content.replaceChildren(element("p", error.message, "message"));
}
