// Token Radar 2: a static, zero-network dashboard for the pre-token board.
// Reads window.RADAR from data.js, renders the ranked table, the model and a farm plan per protocol.
// impliedOf() below mirrors lib/model.ts exactly, and an audit at the bottom proves it row by row.
(function () {
	'use strict';

	var D = window.RADAR;
	var root = document.getElementById('board');
	if (!D) {
		if (root) root.textContent = 'Token Radar: data.js did not load, so there is no board to show.';
		return;
	}

	/* ------------------------------------------------------------------ *
	 * The model, mirrored from lib/model.ts. Constants arrive in data.js. *
	 * ------------------------------------------------------------------ */

	function sectorFor(category, model) {
		var c = (category || '').toLowerCase();
		if (c) {
			for (var i = 0; i < model.sector_rules.length; i += 1) {
				var rule = model.sector_rules[i];
				for (var j = 0; j < rule.keywords.length; j += 1) {
					if (c.indexOf(rule.keywords[j]) >= 0) return rule;
				}
			}
		}
		return { key: 'default', label: model.sector_default_label, multiple: model.sector_default, note: model.sector_default_note };
	}

	function growthFor(change, model) {
		if (change === null || change === undefined) return { pct: null, multiplier: model.growth_unknown };
		if (change >= 0) {
			var up = Math.min(change, model.growth_up_cap);
			return { pct: up, multiplier: 1 + (up / 100) * model.growth_up_weight };
		}
		var down = Math.max(change, model.growth_down_cap);
		return { pct: down, multiplier: 1 + (down / 100) * model.growth_down_weight };
	}

	function windowFor(age, model) {
		var stops = model.window_stops;
		var effective = Math.max(0, age === null || age === undefined ? model.unknown_age_days : age);
		if (effective <= stops[0].at) return { multiplier: stops[0].value, age: effective };
		for (var i = 1; i < stops.length; i += 1) {
			var low = stops[i - 1];
			var high = stops[i];
			if (effective <= high.at) {
				var t = (effective - low.at) / (high.at - low.at);
				return { multiplier: low.value + (high.value - low.value) * t, age: effective };
			}
		}
		return { multiplier: stops[stops.length - 1].value, age: effective };
	}

	// The same arithmetic, in the same order, as impliedValue() in lib/model.ts. The audit below
	// compares every recomputation with the implied_value_usd data.js carries.
	function impliedOf(row, model) {
		var sector = sectorFor(row.category, model);
		var growth = growthFor(row.change_7d, model);
		var windowed = windowFor(row.age_days, model);
		return Math.max(1, Math.round(row.tvl_usd * sector.multiple * growth.multiplier * windowed.multiplier));
	}

	var auditMisses = D.rows.filter(function (row) { return impliedOf(row, D.model) !== row.implied_value_usd; });

	/* ----------------------------- formatting ----------------------------- */

	var USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

	function money(n) {
		if (n === null || n === undefined || !isFinite(n)) return 'n/a';
		var abs = Math.abs(n);
		if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
		if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
		if (abs >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
		return USD.format(n);
	}
	function fullMoney(n) {
		return n === null || n === undefined || !isFinite(n) ? 'n/a' : USD.format(n);
	}
	function pct(n) {
		if (n === null || n === undefined || !isFinite(n)) return 'n/a';
		return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
	}
	function ageText(days) {
		if (days === null || days === undefined) return 'n/a';
		if (days >= 365) return (days / 365).toFixed(1) + 'y';
		return Math.round(days) + 'd';
	}
	function mult(n, digits) {
		return '×' + n.toFixed(digits === undefined ? 2 : digits);
	}
	function rankText(rank) {
		return rank < 10 ? '0' + rank : String(rank);
	}
	function chainSummary(chains) {
		var list = chains || [];
		if (list.length === 0) return 'chain n/a';
		if (list.length <= 2) return list.join(' · ');
		return list.slice(0, 2).join(' · ') + ' +' + (list.length - 2);
	}
	function sectorTone(multiple) {
		if (multiple >= 0.45) return 'tone-lime';
		if (multiple >= 0.35) return 'tone-teal';
		if (multiple >= 0.25) return 'tone-sand';
		return 'tone-slate';
	}

	/* ------------------------------ DOM helper ---------------------------- */

	function append(node, child) {
		if (child === null || child === undefined || child === false) return;
		if (Array.isArray(child)) {
			child.forEach(function (c) { append(node, c); });
			return;
		}
		if (typeof child === 'string' || typeof child === 'number') {
			node.appendChild(document.createTextNode(String(child)));
			return;
		}
		node.appendChild(child);
	}

	function h(tag, props) {
		var node = document.createElement(tag);
		if (props) {
			Object.keys(props).forEach(function (key) {
				var value = props[key];
				if (value === null || value === undefined || value === false) return;
				if (key === 'class') node.className = value;
				else if (key === 'text') node.textContent = value;
				else if (key === 'style') node.setAttribute('style', value);
				else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), value);
				else if (value === true) node.setAttribute(key, '');
				else node.setAttribute(key, String(value));
			});
		}
		for (var i = 2; i < arguments.length; i += 1) append(node, arguments[i]);
		return node;
	}

	/* ---------------------- farm plan, mirrored from model.ts ---------------------- */

	var GAS_HIGH = { action: '$6-12', weekly: '$5-9', exit: '$6-12' };
	var GAS_MID = { action: '$2-5', weekly: '$1-3', exit: '$2-5' };
	var GAS_LOW = { action: '$0.50-2', weekly: '$0.50-1.50', exit: '$0.50-2' };
	var PRICEY_CHAINS = ['ethereum', 'bitcoin', 'binance', 'bnb'];
	var CHEAP_CHAINS = ['solana', 'monad', 'base', 'arbitrum', 'optimism', 'polygon', 'sui', 'aptos', 'linea', 'mantle',
		'sonic', 'plasma', 'hyperliquid l1', 'ink', 'scroll', 'blast', 'zksync', 'starknet', 'berachain', 'avalanche',
		'tron', 'stellar', 'algorand', 'ripple', 'world chain', 'robinhood chain', 'plume mainnet', 'mezo', 'pharos',
		'noble', 'bsquared', 'core', 'babylon genesis', 'zircuit', 'sophon', 'bittensor', 'flare'];

	function gasFor(chains) {
		var lower = (chains || []).map(function (c) { return c.toLowerCase(); });
		for (var i = 0; i < lower.length; i += 1) {
			if (PRICEY_CHAINS.indexOf(lower[i]) >= 0) return GAS_HIGH;
			if (CHEAP_CHAINS.indexOf(lower[i]) >= 0) return GAS_LOW;
		}
		return GAS_MID;
	}
	function farmChain(p) {
		return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
	}
	function capitalFor(p) {
		if (p.tvl_usd >= 5e9) return 250;
		if (p.tvl_usd >= 1e9) return 150;
		if (p.tvl_usd >= 1e8) return 100;
		return 50;
	}
	function holdDaysFor(age) {
		if (age === null || age === undefined) return 45;
		if (age < 180) return 60;
		if (age < 365) return 45;
		return 30;
	}
	function actionFor(p, capital, chain) {
		var c = (p.category || '').toLowerCase();
		var name = p.name;
		function has() {
			for (var i = 0; i < arguments.length; i += 1) if (c.indexOf(arguments[i]) >= 0) return true;
			return false;
		}
		if (has('perpetual', 'derivative', 'basis trading', 'options', 'leveraged', 'synthetic')) {
			return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and place one small, fully collateralised position.';
		}
		if (has('lend', 'cdp', 'collateral', 'borrow')) {
			return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a little against it and repay before the snapshot.';
		}
		if (has('curator', 'allocator', 'vault', 'strategy', 'governance')) {
			return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares in the same wallet.';
		}
		if (has('bridge')) {
			return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the funds in one of its listed apps.';
		}
		if (has('restak', 'staking', 'stake', 'lsd', 'lrt')) {
			return 'Stake $' + capital + " of " + chain + "'s native asset through " + name + ' and keep the liquid receipt token.';
		}
		if (has('insurance', 'cover')) {
			return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy receipt.';
		}
		if (has('rwa', 'real-world', 'treasury', 'tokenized')) {
			return "Mint $" + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it in the same wallet.';
		}
		if (has('payment', 'stable', 'card')) {
			return "Mint or deposit $" + capital + " of " + name + "'s stable asset on " + chain + ' and hold a small balance.';
		}
		if (has('dex', 'swap', 'yield', 'farm', 'liquidity', 'amm', 'index')) {
			return "Provide $" + capital + " of liquidity to " + name + "'s deepest pool on " + chain + ', paired with a stablecoin where the app allows.';
		}
		if (has('prediction')) {
			return 'Fund $' + capital + ' and place one small position in a live market on ' + name + '.';
		}
		if (has('chain', 'infra')) {
			return 'Bridge $' + capital + ' onto ' + chain + ', make one swap in a native app, and leave the balance in the ecosystem.';
		}
		return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the season.';
	}
	function farmSteps(p) {
		var chain = farmChain(p);
		var capital = capitalFor(p);
		var hold = holdDaysFor(p.age_days);
		var gas = gasFor(p.chains);
		return [
			{
				text: 'Create a brand-new wallet for this farm alone; write the seed phrase on paper and never reuse the wallet for funds you plan to keep.',
				cost: 'free, and the wallet holds only the farm capital',
				time: '5 minutes'
			},
			{
				text: actionFor(p, capital, chain),
				cost: '$' + capital + ' of capital plus ' + gas.action + ' of gas on ' + chain,
				time: '15-20 minutes'
			},
			{
				text: 'Make one small qualifying action every week: a swap, a top-up, a borrow-and-repay, or a live governance vote.',
				cost: gas.weekly + ' of gas on ' + chain + ' each week',
				time: '10 minutes a week'
			},
			{
				text: 'Keep the position open for at least ' + hold + ' days so your activity spans several snapshots, not just one.',
				cost: 'the $' + capital + ' stays at work, with no extra spend',
				time: hold + ' days'
			},
			{
				text: "Once a month, open the protocol's own app and documentation to check for a points, season or rewards page; ignore links from anywhere else.",
				cost: 'free',
				time: '10 minutes a month'
			},
			{
				text: 'Claim only from the official page you navigated to yourself, and never pay a fee, approve a raw transaction or share a seed phrase to claim.',
				cost: 'no fee, and never pay to claim',
				time: '10 minutes'
			},
			{
				text: 'When the season ends, withdraw, repay any borrow and swap reward tokens into a stablecoin you trust.',
				cost: gas.exit + ' of gas on ' + chain + ' to unwind',
				time: '20 minutes'
			},
			{
				text: 'Log the wallet address, every date, position and transaction hash in a farm journal you keep offline.',
				cost: 'free',
				time: '5 minutes'
			}
		];
	}

	/* ------------------------------ state & hash ------------------------------ */

	var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

	function readHash() {
		var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
		if (params.get('q')) state.q = params.get('q');
		if (params.get('category')) state.category = params.get('category');
		if (params.get('tab') === 'live') state.tab = 'live';
		if (params.get('p')) state.selected = params.get('p');
	}
	function writeHash() {
		var params = new URLSearchParams();
		if (state.q) params.set('q', state.q);
		if (state.category !== 'all') params.set('category', state.category);
		if (state.tab === 'live') params.set('tab', 'live');
		if (state.selected) params.set('p', state.selected);
		var next = params.toString();
		var url = next ? '#' + next : window.location.pathname + window.location.search;
		window.history.replaceState(null, '', url);
	}

	var categories = [];
	D.rows.forEach(function (row) {
		var name = row.category || 'Other';
		if (categories.indexOf(name) < 0) categories.push(name);
	});
	categories.sort(function (a, b) { return a.localeCompare(b); });

	function matchesQuery(row) {
		var q = state.q.trim().toLowerCase();
		if (!q) return true;
		var hay = [row.name, row.slug, row.category || '', (row.chains || []).join(' ')].join(' ').toLowerCase();
		return hay.indexOf(q) >= 0;
	}
	function preRows() {
		return D.rows.filter(function (row) {
			if (state.category !== 'all' && (row.category || 'Other') !== state.category) return false;
			return matchesQuery(row);
		});
	}
	function liveRows() {
		return D.live.filter(function (row) {
			if (state.category !== 'all' && (row.category || 'Other') !== state.category) return false;
			return matchesQuery(row);
		});
	}
	function sortValue(row, key) {
		if (key === 'rank') return row.rank;
		if (key === 'name') return row.name.toLowerCase();
		if (key === 'sector') return sectorFor(row.category, D.model).multiple;
		if (key === 'tvl') return row.tvl_usd;
		if (key === 'growth') return row.change_7d === null || row.change_7d === undefined ? -Infinity : row.change_7d;
		if (key === 'age') return row.age_days === null || row.age_days === undefined ? Infinity : row.age_days;
		return row.implied_value_usd;
	}
	function sortedRows(list) {
		return list.slice().sort(function (a, b) {
			var av = sortValue(a, state.sort);
			var bv = sortValue(b, state.sort);
			if (av < bv) return -state.dir;
			if (av > bv) return state.dir;
			return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
		});
	}

	/* ------------------------------ chrome pieces ------------------------------ */

	function brand() {
		return h('div', { class: 'brand' },
			h('span', { class: 'mark', 'aria-hidden': 'true' }),
			h('div', { class: 'brand-text' },
				h('span', { class: 'brand-name', text: 'Token Radar' }),
				h('span', { class: 'brand-sub', text: 'pre-token launch intelligence' })
			)
		);
	}

	function masthead() {
		return h('header', { class: 'masthead' },
			h('div', { class: 'mast-inner' },
				brand(),
				h('div', { class: 'mast-meta' },
					h('span', { class: 'meta-chip' }, h('i', { class: 'dot' }), 'snapshot ' + D.as_of),
					h('span', { class: 'meta-chip' }, D.model_version + ' model'),
					h('span', { class: 'meta-chip meta-quiet', text: 'static · no network' })
				)
			)
		);
	}

	function stat(label, value) {
		return h('div', { class: 'stat' },
			h('b', { class: 'num', text: value }),
			h('span', { text: label })
		);
	}

	function miniFactor(label, value) {
		return h('div', { class: 'mini-factor' },
			h('span', { text: label }),
			h('b', { class: 'num', text: value })
		);
	}

	function spotlight() {
		var top = D.rows[0];
		if (!top) return null;
		var sector = sectorFor(top.category, D.model);
		return h('aside', { class: 'spotlight', 'aria-label': 'Top-ranked protocol' },
			h('div', { class: 'spot-head' },
				h('span', { class: 'eyebrow', text: 'Top signal' }),
				h('span', { class: 'rank-pill', text: 'rank 1 / ' + D.board_size })
			),
			h('h2', { class: 'spot-name', text: top.name }),
			h('p', { class: 'spot-meta', text: (top.category || 'Other') + ' · ' + chainSummary(top.chains) }),
			h('div', { class: 'spot-value' },
				h('b', { class: 'num', text: fullMoney(top.implied_value_usd) }),
				h('span', { text: 'implied token-day value' })
			),
			h('div', { class: 'spot-factors' },
				miniFactor('TVL', money(top.tvl_usd)),
				miniFactor('Sector', mult(sector.multiple)),
				miniFactor('Growth', mult(growthFor(top.change_7d, D.model).multiplier, 3)),
				miniFactor('Window', mult(windowFor(top.age_days, D.model).multiplier, 3))
			)
		);
	}

	function hero() {
		return h('section', { class: 'hero' },
			h('div', { class: 'hero-copy' },
				h('p', { class: 'eyebrow', text: 'Pre-token intelligence · DefiLlama snapshot' }),
				h('h1', null, 'The protocols closest to a ', h('em', { text: 'token launch' }), ', ranked.'),
				h('p', { class: 'lede', text: 'Every watchlist protocol that records no token, joined by the largest early candidates below the floor. Implied value blends four signals the snapshot already carries: TVL, sector, seven-day growth, and how long each protocol has run without a token. It is a model, not a promise.' }),
				h('div', { class: 'hero-stats' },
					stat('watchlist covered', D.watchlist_size + ' / ' + D.watchlist_size),
					stat('rows ranked', String(D.board_size)),
					stat('early radar', String(D.early_size)),
					stat('live set aside', String(D.live_size))
				)
			),
			spotlight()
		);
	}

	function methodStrip() {
		return h('section', { class: 'method-strip', 'aria-label': 'Model summary' },
			h('div', { class: 'method-formula' },
				h('span', { class: 'eyebrow', text: 'The claim' }),
				h('code', null, h('span', { class: 'dim', text: 'implied = round( ' }), 'TVL', h('span', { class: 'dim', text: ' × ' }), 'sector', h('span', { class: 'dim', text: ' × ' }), 'growth', h('span', { class: 'dim', text: ' × ' }), 'window', h('span', { class: 'dim', text: ' )' }))
			),
			h('ol', { class: 'method-factors' },
				h('li', null, h('span', { class: 'fact-no', text: '01' }), h('b', { text: 'Size' }), h('span', { text: 'TVL in dollars' })),
				h('li', null, h('span', { class: 'fact-no', text: '02' }), h('b', { text: 'Sector' }), h('span', { text: 'category multiple' })),
				h('li', null, h('span', { class: 'fact-no', text: '03' }), h('b', { text: 'Growth' }), h('span', { text: '7d change, asymmetric' })),
				h('li', null, h('span', { class: 'fact-no', text: '04' }), h('b', { text: 'Window' }), h('span', { text: 'age hump, not a ramp' }))
			)
		);
	}

	var searchEl;
	var categoryEl;
	var countEl;
	var preBtn;
	var liveBtn;
	var tableSlot;

	function controls() {
		searchEl = h('input', {
			type: 'search',
			id: 'q',
			placeholder: 'Search a protocol, category or chain',
			value: state.q,
			autocomplete: 'off',
			'aria-label': 'Search the board'
		});
		searchEl.addEventListener('input', function () {
			state.q = searchEl.value;
			writeHash();
			renderTable();
		});

		categoryEl = h('select', { id: 'category', 'aria-label': 'Filter by category' },
			h('option', { value: 'all', text: 'All categories' }),
			categories.map(function (name) {
				return h('option', { value: name, text: name, selected: name === state.category ? 'selected' : null });
			})
		);
		categoryEl.addEventListener('change', function () {
			state.category = categoryEl.value;
			writeHash();
			renderTable();
		});

		preBtn = h('button', {
			type: 'button',
			class: 'tab',
			'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false',
			onclick: function () {
				if (state.tab === 'pre-token') return;
				state.tab = 'pre-token';
				writeHash();
				renderTable();
			}
		}, 'Pre-token', h('span', { class: 'tab-count', text: String(D.rows.length) }));

		liveBtn = h('button', {
			type: 'button',
			class: 'tab',
			'aria-pressed': state.tab === 'live' ? 'true' : 'false',
			onclick: function () {
				if (state.tab === 'live') return;
				state.tab = 'live';
				writeHash();
				renderTable();
			}
		}, 'Live token', h('span', { class: 'tab-count', text: String(D.live.length) }));

		countEl = h('span', { class: 'count', 'aria-live': 'polite' });

		return h('div', { class: 'controls' },
			h('div', { class: 'field field-search' },
				h('label', { for: 'q', text: 'Search' }),
				searchEl
			),
			h('div', { class: 'field' },
				h('label', { for: 'category', text: 'Category' }),
				categoryEl
			),
			h('div', { class: 'field field-tabs' },
				h('span', { class: 'field-label', text: 'Token status' }),
				h('div', { class: 'tabs', role: 'group', 'aria-label': 'Token status' }, preBtn, liveBtn)
			),
			countEl
		);
	}

	function sortHeader(key, label, numeric) {
		var active = state.sort === key;
		return h('th', {
			scope: 'col',
			class: numeric ? 'num-col' : null,
			'aria-sort': active ? (state.dir < 0 ? 'descending' : 'ascending') : 'none'
		},
			h('button', {
				type: 'button',
				class: 'sort-btn' + (active ? ' active' : ''),
				onclick: function () {
					if (state.sort === key) state.dir = -state.dir;
					else {
						state.sort = key;
						state.dir = key === 'rank' || key === 'name' ? 1 : -1;
					}
					renderTable();
				}
			},
				h('span', { text: label }),
				h('span', { class: 'sort-arrow' + (active ? ' on' : ''), 'aria-hidden': 'true', text: active ? (state.dir < 0 ? '↓' : '↑') : '↕' })
			)
		);
	}

	function sectorChip(category) {
		var sector = sectorFor(category, D.model);
		return h('div', { class: 'sector-cell' },
			h('span', { class: 'chip ' + sectorTone(sector.multiple) }, h('b', { class: 'num', text: mult(sector.multiple) })),
			h('span', { class: 'sector-label', text: sector.label, title: sector.note })
		);
	}

	function boardTable() {
		var rows = sortedRows(preRows());
		var tbody = h('tbody');

		if (rows.length === 0) {
			return emptyState();
		}

		var topValue = rows.reduce(function (max, row) { return Math.max(max, row.implied_value_usd); }, 1);
		rows.forEach(function (row) {
			var growth = row.change_7d;
			var growthClass = growth === null || growth === undefined ? 'neutral' : growth >= 0 ? 'pos' : 'neg';
			var share = Math.max(2, Math.round((row.implied_value_usd / topValue) * 100));
			var tr = h('tr', {
				'data-slug': row.slug,
				'data-selected': state.selected === row.slug ? 'true' : 'false',
				tabindex: '0',
				onclick: function () { openDetail(row.slug); },
				onkeydown: function (event) {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						openDetail(row.slug);
					}
				}
			},
				h('td', { class: 'col-rank' },
					h('span', { class: 'rank-num' + (row.rank <= 3 ? ' top' : ''), text: rankText(row.rank) })
				),
				h('td', { class: 'col-proto' },
					h('div', { class: 'proto' },
						h('b', { text: row.name }),
						h('span', { class: 'proto-meta', text: (row.category || 'Other') + ' · ' + chainSummary(row.chains) })
					)
				),
				h('td', { class: 'col-sector' }, sectorChip(row.category)),
				h('td', { class: 'num-col col-tvl' }, money(row.tvl_usd)),
				h('td', { class: 'num-col col-growth ' + growthClass, text: pct(growth) }),
				h('td', { class: 'num-col col-age', text: ageText(row.age_days) }),
				h('td', { class: 'num-col col-implied' },
					h('div', { class: 'implied-wrap' },
						h('b', { class: 'num implied-value', text: money(row.implied_value_usd) }),
						h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: 'width:' + share + '%' }))
					)
				)
			);
			tbody.appendChild(tr);
		});

		return h('section', { class: 'panel board-panel' },
			h('div', { class: 'panel-head' },
				h('div', null,
					h('p', { class: 'eyebrow', text: 'Ranked board' }),
					h('h2', { text: 'Pre-token protocols by implied value' })
				),
				h('p', { class: 'panel-note', text: 'Watchlist floor $' + Math.round(D.floor_usd / 1e6) + 'M, plus ' + D.early_size + ' early protocols below it. Every row records no token. Select a row for its model and farm plan.' })
			),
			h('div', { class: 'table-wrap' },
				h('table', null,
					h('caption', { class: 'sr-only', text: 'Pre-token protocols ranked by implied value, strongest first.' }),
					h('thead', null,
						h('tr', null,
							sortHeader('rank', 'Rank'),
							sortHeader('name', 'Protocol'),
							sortHeader('sector', 'Sector'),
							sortHeader('tvl', 'TVL', true),
							sortHeader('growth', '7d change', true),
							sortHeader('age', 'Age', true),
							sortHeader('implied', 'Implied value', true)
						)
					),
					tbody
				)
			)
		);
	}

	function liveTable() {
		var rows = liveRows();
		if (rows.length === 0) return emptyState();
		var tbody = h('tbody');
		rows.forEach(function (row) {
			var growth = row.change_7d;
			var growthClass = growth === null || growth === undefined ? 'neutral' : growth >= 0 ? 'pos' : 'neg';
			tbody.appendChild(h('tr', { class: 'live-row' },
				h('td', { class: 'col-rank' }, h('span', { class: 'rank-num muted', text: '—' })),
				h('td', { class: 'col-proto' },
					h('div', { class: 'proto' },
						h('b', { text: row.name }),
						h('span', { class: 'proto-meta', text: (row.category || 'Other') + ' · ' + chainSummary(row.chains) })
					)
				),
				h('td', { class: 'col-sector' }, sectorChip(row.category)),
				h('td', { class: 'num-col col-tvl' }, money(row.tvl_usd)),
				h('td', { class: 'num-col col-growth ' + growthClass, text: pct(growth) }),
				h('td', { class: 'num-col col-mcap' }, money(row.mcap_usd)),
				h('td', { class: 'col-status' }, h('span', { class: 'status-pill', text: 'trades' }))
			));
		});
		return h('section', { class: 'panel board-panel' },
			h('div', { class: 'panel-head' },
				h('div', null,
					h('p', { class: 'eyebrow', text: 'Market reference' }),
					h('h2', { text: 'Live-token protocols, set aside' })
				),
				h('p', { class: 'panel-note', text: 'These protocols already trade, so market cap is a fact, not a model. They never enter the ranked pre-token board.' })
			),
			h('div', { class: 'table-wrap' },
				h('table', null,
					h('caption', { class: 'sr-only', text: 'Live-token protocols by market cap, separate from the ranked board.' }),
					h('thead', null,
						h('tr', null,
							h('th', { scope: 'col', text: 'Rank' }),
							h('th', { scope: 'col', text: 'Protocol' }),
							h('th', { scope: 'col', text: 'Sector' }),
							h('th', { scope: 'col', class: 'num-col', text: 'TVL' }),
							h('th', { scope: 'col', class: 'num-col', text: '7d change' }),
							h('th', { scope: 'col', class: 'num-col', text: 'Market cap' }),
							h('th', { scope: 'col', text: 'Status' })
						)
					),
					tbody
				)
			)
		);
	}

	function emptyState() {
		return h('section', { class: 'panel' },
			h('div', { class: 'empty' },
				h('p', { class: 'eyebrow', text: 'No matches' }),
				h('h2', { text: 'Nothing on the board fits that filter.' }),
				h('p', { class: 'sub', text: 'Clear the search or choose another category to see the ranking again.' }),
				h('button', {
					type: 'button',
					class: 'button',
					onclick: function () {
						state.q = '';
						state.category = 'all';
						if (searchEl) searchEl.value = '';
						if (categoryEl) categoryEl.value = 'all';
						writeHash();
						renderTable();
					}
				}, 'Clear filters')
			)
		);
	}

	function mixPanel() {
		var counts = {};
		D.rows.forEach(function (row) {
			var label = sectorFor(row.category, D.model).label;
			counts[label] = (counts[label] || 0) + 1;
		});
		var list = Object.keys(counts).map(function (label) { return { label: label, n: counts[label] }; });
		list.sort(function (a, b) { return b.n - a.n || a.label.localeCompare(b.label); });
		var top = list.slice(0, 5);
		var rest = list.slice(5).reduce(function (sum, item) { return sum + item.n; }, 0);
		if (rest > 0) top.push({ label: 'Other sectors', n: rest, other: true });
		var total = D.rows.length;

		var bar = h('div', { class: 'mix-bar', role: 'img', 'aria-label': 'Category mix of the ' + total + ' ranked rows' });
		var legend = h('div', { class: 'mix-legend' });
		top.forEach(function (item, i) {
			var share = (item.n / total) * 100;
			bar.appendChild(h('span', {
				class: 'mix-seg v' + ((i % 6) + 1),
				style: 'width:' + share.toFixed(2) + '%',
				title: item.label + ': ' + item.n + ' rows'
			}));
			legend.appendChild(h('div', { class: 'mix-item' },
				h('span', { class: 'mix-dot v' + ((i % 6) + 1), 'aria-hidden': 'true' }),
				h('span', { class: 'mix-label', text: item.label }),
				h('b', { class: 'num', text: String(item.n) }),
				h('span', { class: 'mix-pct', text: Math.round(share) + '%' })
			));
		});

		return h('section', { class: 'panel mix-panel' },
			h('div', { class: 'panel-head' },
				h('div', null,
					h('p', { class: 'eyebrow', text: 'The field' }),
					h('h2', { text: 'What the board is made of' })
				),
				h('p', { class: 'panel-note', text: 'Share of the ' + total + ' ranked rows by sector multiple.' })
			),
			h('div', { class: 'mix-body' }, bar, legend)
		);
	}

	function factorCard(no, label, text) {
		return h('div', { class: 'factor-card' },
			h('span', { class: 'factor-no', text: no }),
			h('h3', { text: label }),
			h('p', { text: text })
		);
	}

	function modelPanel() {
		var sectorRows = D.model.sector_rules.map(function (rule, index) {
			return h('div', { class: 'sector-row' },
				h('div', { class: 'sector-row-head' },
					h('div', null,
						h('b', { text: (index + 1 < 10 ? '0' : '') + (index + 1) + ' · ' + rule.label }),
						h('span', { class: 'sector-words', text: rule.keywords.join(' · ') })
					),
					h('span', { class: 'chip ' + sectorTone(rule.multiple) }, h('b', { class: 'num', text: mult(rule.multiple) }))
				),
				h('div', { class: 'sector-track', 'aria-hidden': 'true' },
					h('i', { class: 'bar-fill ' + sectorTone(rule.multiple), style: 'width:' + Math.round((rule.multiple / 0.5) * 100) + '%' })
				),
				h('p', { class: 'sector-note', text: rule.note })
			);
		});
		sectorRows.push(h('div', { class: 'sector-row' },
			h('div', { class: 'sector-row-head' },
				h('div', null,
					h('b', { text: D.model.sector_default_label + ' (default)' }),
					h('span', { class: 'sector-words', text: 'no keyword matched' })
				),
				h('span', { class: 'chip ' + sectorTone(D.model.sector_default) }, h('b', { class: 'num', text: mult(D.model.sector_default) }))
			),
			h('div', { class: 'sector-track', 'aria-hidden': 'true' },
				h('i', { class: 'bar-fill ' + sectorTone(D.model.sector_default), style: 'width:' + Math.round((D.model.sector_default / 0.5) * 100) + '%' })
			),
			h('p', { class: 'sector-note', text: D.model.sector_default_note })
		));

		return h('section', { class: 'panel model-panel', id: 'model' },
			h('div', { class: 'panel-head' },
				h('div', null,
					h('p', { class: 'eyebrow', text: 'Method' }),
					h('h2', { text: 'How implied value is computed' })
				),
				h('p', { class: 'panel-note', text: 'One function, four factors, no hand-picked protocol names. Category keywords drive the sector multiple; every other input is a snapshot field.' })
			),
			h('div', { class: 'factor-grid' },
				factorCard('01', 'Size', "The protocol's TVL in dollars on snapshot day, taken as-is from DefiLlama. It is the base every other factor multiplies."),
				factorCard('02', 'Sector', 'The first matching category keyword picks a multiple from 0.15 (bridges) to 0.50 (RWA and chains). No match takes the ' + D.model.sector_default.toFixed(2) + ' default.'),
				factorCard('03', 'Growth', 'Seven-day TVL change, asymmetric because growth is scarce: gains count at ' + D.model.growth_up_weight + '× their rate, losses at ' + D.model.growth_down_weight + '×, capped at +' + D.model.growth_up_cap + '% and ' + D.model.growth_down_cap + '%. A missing reading is neutral at 1.00×.'),
				factorCard('04', 'Window', 'Age since first listing, as a hump: 0.55 at day 0, peaking at 1.00 between 270 and 540 days, then decaying to 0.60 after 1,500 days. A missing listing date is scored at ' + D.model.unknown_age_days + ' days.')
			),
			h('div', { class: 'sector-ref' },
				h('div', { class: 'sector-ref-head' },
					h('h3', { text: 'Sector multiple' }),
					h('p', { class: 'sub', text: 'Matched top to bottom on the lowercased category string; the first hit wins, so earlier rows override later ones.' })
				),
				h('div', { class: 'sector-list' }, sectorRows)
			),
			h('div', { class: 'model-foot' },
				h('p', { class: 'audit ' + (auditMisses.length === 0 ? 'ok' : 'bad') },
					h('span', { class: 'audit-dot', 'aria-hidden': 'true' }),
					auditMisses.length === 0
						? 'Model audit: all ' + D.rows.length + ' ranked rows recompute in this page to the exact implied_value_usd in board.json.'
						: 'Model audit: ' + auditMisses.length + ' of ' + D.rows.length + ' rows differ from board.json. The data may be stale; regenerate data.js.'
				),
				h('p', { class: 'sub', text: 'Model ' + D.model_version + ' · snapshot ' + D.as_of + ' · floor $' + Math.round(D.floor_usd / 1e6) + 'M. Implied values are estimates of a hypothetical token-day value, not prices, and a snapshot record is not proof a token does not exist.' })
			)
		);
	}

	function footer() {
		return h('footer', { class: 'site-foot' },
			h('span', { text: 'Token Radar · pre-token launch intelligence' }),
			h('span', { class: 'mono', text: D.model_version + ' / ' + D.as_of }),
			h('span', { text: 'Scores are estimates. Confirm token status on the protocol’s own site.' })
		);
	}

	/* ------------------------------ detail drawer ------------------------------ */

	var dialog = h('dialog', { class: 'detail', 'aria-labelledby': 'detail-title' });
	dialog.addEventListener('close', function () {
		var previous = state.selected;
		state.selected = null;
		writeHash();
		renderTable();
		if (previous) {
			var again = tableSlot.querySelector('tr[data-slug="' + previous + '"]');
			if (again) again.focus();
		}
	});

	function closeDetail() {
		if (dialog.open) dialog.close();
		else {
			dialog.removeAttribute('open');
			state.selected = null;
			writeHash();
			renderTable();
		}
	}

	function detailFactor(label, value, note) {
		return h('div', { class: 'detail-factor' },
			h('span', { class: 'detail-factor-label', text: label }),
			h('b', { class: 'detail-factor-value num', text: value }),
			h('span', { class: 'detail-factor-note', text: note })
		);
	}

	function openDetail(slug) {
		var row = null;
		D.rows.forEach(function (candidate) { if (candidate.slug === slug) row = candidate; });
		if (!row) return;
		state.selected = slug;
		writeHash();
		renderTable();

		var sector = sectorFor(row.category, D.model);
		var growth = growthFor(row.change_7d, D.model);
		var windowed = windowFor(row.age_days, D.model);
		var recomputed = impliedOf(row, D.model);
		var steps = farmSteps(row);

		var growthNote;
		if (row.change_7d === null || row.change_7d === undefined) {
			growthNote = 'No 7-day reading in the snapshot; scored as neutral 1.00×.';
		} else {
			growthNote = pct(row.change_7d) + ' over seven days; ' + (row.change_7d >= 0 ? 'gains count at ' + D.model.growth_up_weight + '× the rate' : 'losses count at ' + D.model.growth_down_weight + '× the rate') + '.';
			if (growth.pct !== row.change_7d) growthNote += ' Clamped to ' + (row.change_7d >= 0 ? '+' : '') + growth.pct + '%.';
		}
		var windowNote = row.age_days === null || row.age_days === undefined
			? 'No listing date; scored at the ' + D.model.unknown_age_days + '-day default.'
			: row.age_days + ' days since first listing; the premium peaks between 270 and 540 days.';
		var auditLine = recomputed === row.implied_value_usd
			? 'Recomputed here: ' + fullMoney(recomputed) + ' — identical to the number in board.json.'
			: 'Recomputed here: ' + fullMoney(recomputed) + ' — different from board.json; the data may be stale.';

		var stepList = h('ol', { class: 'steps' });
		steps.forEach(function (step, i) {
			stepList.appendChild(h('li', null,
				h('span', { class: 'step-num', text: String(i + 1).padStart(2, '0') }),
				h('div', { class: 'step-copy' },
					h('p', { class: 'step-text', text: step.text }),
					h('div', { class: 'step-meta' },
						h('span', { class: 'step-cost' }, h('i', { text: 'Cost' }), step.cost),
						h('span', { class: 'step-time' }, h('i', { text: 'Time' }), step.time)
					)
				)
			));
		});

		dialog.textContent = '';
		dialog.appendChild(h('div', { class: 'detail-shell' },
			h('div', { class: 'detail-top' },
				h('span', { class: 'eyebrow', text: 'Protocol dossier' }),
				h('button', { type: 'button', class: 'close', 'aria-label': 'Close detail view', onclick: closeDetail }, 'Close ×')
			),
			h('div', { class: 'detail-body' },
				h('section', { class: 'claim' },
					h('p', { class: 'eyebrow', text: 'Rank ' + rankText(row.rank) + ' of ' + D.board_size + ' · records no token' }),
					h('h2', { id: 'detail-title', class: 'detail-name', text: row.name }),
					h('p', { class: 'detail-meta', text: (row.category || 'Other') + ' · ' + ((row.chains || []).join(', ') || 'chain n/a') }),
					h('div', { class: 'claim-value' },
						h('b', { class: 'num', text: fullMoney(row.implied_value_usd) }),
						h('span', { text: 'implied value if a token launched today' })
					),
					h('p', { class: 'audit-line ' + (recomputed === row.implied_value_usd ? 'ok' : 'bad') },
						h('span', { class: 'audit-dot', 'aria-hidden': 'true' }),
						auditLine
					)
				),
				h('section', { class: 'detail-section' },
					h('h3', { text: 'The four factors' }),
					h('div', { class: 'detail-factors' },
						detailFactor('TVL', money(row.tvl_usd), 'Snapshot TVL on ' + D.as_of + '.'),
						detailFactor('Sector', mult(sector.multiple), sector.label + '. ' + sector.note),
						detailFactor('Growth', mult(growth.multiplier, 3), growthNote),
						detailFactor('Window', mult(windowed.multiplier, 3), windowNote)
					),
					h('div', { class: 'equation' },
						h('span', { class: 'eq-key', text: 'round(' }),
						h('span', { class: 'num', text: fullMoney(row.tvl_usd) + ' × ' + sector.multiple.toFixed(2) + ' × ' + growth.multiplier.toFixed(4) + ' × ' + windowed.multiplier.toFixed(4) }),
						h('span', { class: 'eq-key', text: ') = ' }),
						h('b', { class: 'num eq-result', text: fullMoney(row.implied_value_usd) })
					),
					h('p', { class: 'sub equation-note', text: 'Multipliers are shown to four decimals; the result uses the unrounded factors.' })
				),
				h('section', { class: 'detail-section' },
					h('h3', { text: 'Farm plan' }),
					h('p', { class: 'sub', text: 'Eight steps derived from this protocol’s category, chains, TVL and age. The gas estimate comes from ' + farmChain(row) + '; capital is sized to TVL.' }),
					h('div', { class: 'hygiene' },
						h('b', { text: 'Hygiene rules: ' }),
						'Use a fresh wallet, never share a seed phrase, and never pay to claim. A real protocol asks for neither.'
					),
					stepList
				),
				h('p', { class: 'detail-foot', text: 'Model ' + D.model_version + ' · an estimate, not a price · the sector multiple comes from the category field, never from a list of names.' })
			)
		));

		if (!dialog.open) {
			if (typeof dialog.showModal === 'function') dialog.showModal();
			else dialog.setAttribute('open', '');
		}
		var body = dialog.querySelector('.detail-body');
		if (body) body.scrollTop = 0;
	}

	/* ------------------------------ render ------------------------------ */

	function renderTable() {
		if (!tableSlot) return;
		tableSlot.textContent = '';
		tableSlot.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
		preBtn.setAttribute('aria-pressed', state.tab === 'pre-token' ? 'true' : 'false');
		liveBtn.setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
		var shown = state.tab === 'pre-token' ? preRows().length : liveRows().length;
		var total = state.tab === 'pre-token' ? D.rows.length : D.live.length;
		countEl.textContent = 'Showing ' + shown + ' of ' + total + (state.tab === 'pre-token' ? ' ranked rows' : ' live-token protocols');
	}

	function render() {
		var shell = h('div', { class: 'shell' },
			h('main', null,
				hero(),
				methodStrip(),
				controls(),
				tableSlot = h('div', { class: 'table-slot' }),
				h('div', { class: 'below' }, mixPanel(), modelPanel()),
				footer()
			)
		);
		root.textContent = '';
		root.appendChild(masthead());
		root.appendChild(shell);
		root.setAttribute('aria-busy', 'false');
		document.body.appendChild(dialog);
		renderTable();
		if (state.selected) openDetail(state.selected);
	}

	readHash();
	render();
	window.addEventListener('keydown', function (event) {
		if (event.key === 'Escape' && dialog.open) dialog.close();
	});
})();
