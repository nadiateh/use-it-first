const telegram = window.Telegram.WebApp;
const content = document.querySelector("#content");
const tabs = document.querySelectorAll("nav button");

let overview;
let currentTab = "home";

function element(tag, text, className = "") {
	const node = document.createElement(tag);
	node.textContent = text;
	node.className = className;
	return node;
}

function daysText(days) {
	if (days === null) {
		return "";
	}
	if (days < 0) {
		return "Expired";
	}
	if (days === 0) {
		return "Today";
	}
	return days === 1 ? "1 day" : `${days} days`;
}

function daysColor(days) {
	if (days === null || days > 7) {
		return "";
	}
	return days <= 0 ? "now" : "soon";
}

function buildList(items) {
	const list = document.createElement("ul");
	for (const item of items) {
		const row = document.createElement("li");
		row.append(element("span", item.name, "name"));
		if ("daysLeft" in item && item.daysLeft !== null) {
			row.append(element("span", daysText(item.daysLeft), `days ${daysColor(item.daysLeft)}`));
		}
		list.append(row);
	}
	return list;
}

function showHome() {
	const useFirst = overview.stock.filter((item) => item.daysLeft !== null && item.daysLeft <= 7);
	const others = overview.stock.filter((item) => !useFirst.includes(item));

	content.append(element("h1", "Use these first"));
	if (useFirst.length > 0) {
		content.append(element("p", "Expired or expiring within 7 days", "summary"));
		content.append(element("h2", "This week"), buildList(useFirst));
	} else {
		content.append(element("p", "Nothing expires in the next 7 days.", "summary"));
	}
	if (others.length > 0) {
		content.append(element("h2", "Also at home"), buildList(others));
	}
}

function showGroceries() {
	const count = overview.groceries.length;
	content.append(element("h1", "Grocery list"));
	if (count === 0) {
		content.append(
			element("p", "Your list is empty. Send “need rice, eggs” in the chat.", "message"),
		);
		return;
	}
	content.append(element("p", count === 1 ? "1 item to buy" : `${count} items to buy`, "summary"));
	content.append(element("h2", "To buy"), buildList(overview.groceries));
}

function show(tab) {
	currentTab = tab;
	for (const button of tabs) {
		button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
	}
	content.replaceChildren();
	if (tab === "home") {
		showHome();
	} else {
		showGroceries();
	}
}

async function load() {
	const response = await fetch("/api/overview", {
		headers: { Authorization: `tma ${telegram.initData}` },
	});
	if (response.status === 401) {
		throw new Error("This app is private. Open it from your own Telegram bot.");
	}
	if (!response.ok) {
		throw new Error("Your groceries couldn't load. Close the app and try again.");
	}
	overview = await response.json();
	show(currentTab);
}

for (const button of tabs) {
	button.addEventListener("click", () => {
		if (overview) {
			show(button.dataset.tab);
		}
	});
}

document.documentElement.classList.toggle("dark", telegram.colorScheme === "dark");
telegram.ready();
telegram.expand();

try {
	await load();
} catch (error) {
	content.replaceChildren(element("p", error.message, "message"));
}
